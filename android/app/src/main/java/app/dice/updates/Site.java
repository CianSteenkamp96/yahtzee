package app.dice.updates;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Timer;
import java.util.TimerTask;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

/** Our site, over HTTPS and nowhere else. It gets only the names of files: nothing about the phone or who plays. */
final class Site implements Search.Site {

    private static final int PATIENCE = 20_000;
    /** For a whole file, also when it drips in. */
    private static final long TOO_LONG = 10 * 60_000;
    private final String address;

    Site(String address) {
        this.address = address;
    }

    @Override
    public InputStream open(String name) throws IOException {
        // The cast keeps everything else than HTTPS out.
        return open((HttpsURLConnection) new URL(address + name).openConnection(), TOO_LONG);
    }

    static InputStream open(HttpURLConnection connection, long tooLong) throws IOException {
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(PATIENCE);
        connection.setReadTimeout(PATIENCE);
        connection.setUseCaches(false);
        connection.setRequestProperty("User-Agent", "app");
        // Or Android unpacks it on the way, and the size is another one than we signed.
        connection.setRequestProperty("Accept-Encoding", "identity");
        // The patience above begins again with every byte.
        AtomicBoolean isOver = new AtomicBoolean();
        Timer end = new Timer(true);
        end.schedule(new TimerTask() {
            @Override
            public void run() {
                isOver.set(true);
                connection.disconnect();
            }
        }, tooLong);
        try {
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("The site says " + status);
            return new FilterInputStream(connection.getInputStream()) {
                @Override
                public int read() throws IOException {
                    stopIfOver();
                    return super.read();
                }

                @Override
                public int read(byte[] bytes, int from, int most) throws IOException {
                    stopIfOver();
                    return super.read(bytes, from, most);
                }

                /** `disconnect` can wait for who is reading, and that may never end. */
                private void stopIfOver() throws IOException {
                    if (isOver.get()) throw new IOException("It takes too long");
                }

                @Override
                public void close() throws IOException {
                    end.cancel();
                    super.close();
                    connection.disconnect();
                }
            };
        } catch (IOException | RuntimeException problem) {
            end.cancel();
            connection.disconnect();
            throw problem;
        }
    }
}
