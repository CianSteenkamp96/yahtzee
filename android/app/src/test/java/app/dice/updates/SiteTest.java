package app.dice.updates;

import static java.nio.charset.StandardCharsets.US_ASCII;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import org.junit.Test;

public class SiteTest {

    /** A site that says something, and then one letter at a time for ever. Everything in between is short enough to be patient. */
    private static void drips(String start, IO test) throws Exception {
        try (ServerSocket server = new ServerSocket(0, 5, InetAddress.getLoopbackAddress())) {
            Thread site = new Thread(() -> {
                try (Socket phone = server.accept(); OutputStream out = phone.getOutputStream()) {
                    out.write(start.getBytes(US_ASCII));
                    while (true) {
                        out.write('a');
                        out.flush();
                        Thread.sleep(20);
                    }
                } catch (IOException | InterruptedException gone) {
                    // The phone had enough of it.
                }
            });
            site.setDaemon(true);
            site.start();
            URL url = new URL("http", "127.0.0.1", server.getLocalPort(), "/latest");
            test.with((HttpURLConnection) url.openConnection());
        }
    }

    private interface IO {
        void with(HttpURLConnection connection) throws IOException;
    }

    /** Java also throws a RuntimeException when a connection ends in the middle. `Updates` takes both for no connection. */
    @Test(timeout = 20_000)
    public void aSiteThatGoesOnForEverIsLeft() throws Exception {
        long start = System.nanoTime();
        drips("HTTP/1.1 200 OK\r\nLong: ", connection -> assertThrows(Exception.class, () -> Site.open(connection, 500)));
        drips("HTTP/1.1 200 OK\r\nContent-Length: 999999\r\n\r\n", connection -> {
            try (InputStream in = Site.open(connection, 500)) {
                assertEquals('a', in.read());
                assertThrows(Exception.class, () -> {
                    while (in.read() >= 0);
                    throw new IOException("Cut off");
                });
            }
        });
        assertTrue((System.nanoTime() - start) / 1_000_000 < 10_000);
    }

    @Test
    public void onlyHttpsIsAsked() {
        assertThrows(ClassCastException.class, () -> new Site("http://127.0.0.1:1/").open("latest"));
    }
}
