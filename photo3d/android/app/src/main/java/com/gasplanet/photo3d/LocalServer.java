package com.gasplanet.photo3d;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

/** Hands the app's own files to the browser on this same headset, and to nobody else. */
final class LocalServer {
    interface Files { InputStream open(String path) throws IOException; }

    // Fixed for good: the browser files the photos under this address, so another
    // port would look like an empty app.
    static final int PORT = 41873;
    private final Files files;
    private final ServerSocket socket;
    private final ExecutorService pool = Executors.newCachedThreadPool();

    LocalServer(Files files) throws IOException {
        this.files = files;
        socket = new ServerSocket();
        socket.setReuseAddress(true);
        socket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT));
        Thread t = new Thread(() -> {
            while (!socket.isClosed()) try { Socket s = socket.accept(); pool.execute(() -> answer(s)); } catch (IOException e) { /* closed */ }
        });
        t.setDaemon(true);
        t.start();
    }

    void stop() { try { socket.close(); } catch (IOException e) { /* already */ } pool.shutdownNow(); }

    private void answer(Socket s) {
        try (Socket c = s) {
            c.setSoTimeout(15000);
            BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.ISO_8859_1));
            String first = in.readLine(), host = "";
            if (first == null) return;
            for (String l; (l = in.readLine()) != null && !l.isEmpty(); ) if (l.toLowerCase().startsWith("host:")) host = l.substring(5).trim();
            OutputStream out = new BufferedOutputStream(c.getOutputStream(), 65536);
            String[] p = first.split(" ");
            String path = p.length > 1 ? URLDecoder.decode(p[1].split("[?#]", 2)[0], "UTF-8") : "";
            if (path.equals("/")) path = "/index.html";
            // The host check stops a web site from reaching in under a name of its own.
            boolean fine = p.length == 3 && p[0].equals("GET") && path.startsWith("/") && !path.contains("..") && host.equals("localhost:" + PORT);
            InputStream f = null;
            if (fine) try { f = files.open(path.substring(1)); } catch (IOException e) { /* not one of ours */ }
            if (f == null) { out.write(("HTTP/1.1 " + (fine ? "404 Not Found" : "403 Forbidden") + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1)); out.flush(); return; }
            try (InputStream i = f) {
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: " + type(path) + "\r\nContent-Length: " + i.available()
                    + "\r\nCache-Control: no-cache\r\nCross-Origin-Opener-Policy: same-origin\r\nCross-Origin-Embedder-Policy: require-corp\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
                byte[] b = new byte[65536];
                for (int n; (n = i.read(b)) > 0; ) out.write(b, 0, n);
            }
            out.flush();
        } catch (IOException e) { /* the browser went away */ }
    }

    private static String type(String p) {
        String x = p.substring(p.lastIndexOf('.') + 1);
        switch (x) {
            case "html": return "text/html; charset=utf-8";
            case "js": case "mjs": return "text/javascript; charset=utf-8";
            case "wasm": return "application/wasm";
            case "webmanifest": return "application/manifest+json";
            case "png": return "image/png";
            default: return "application/octet-stream";
        }
    }
}
