package app.dice.updates;

import android.os.SystemClock;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;

/** Our site, over HTTPS and nowhere else. It gets only the names of files: nothing about the phone or who plays. */
final class Site implements Search.Site {

    private static final int PATIENCE = 20_000;
    /** For a whole file. */
    private static final long TOO_LONG = 10 * 60_000;
    private final String address;

    Site(String address) {
        this.address = address;
    }

    @Override
    public InputStream open(String name) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(address + name).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(PATIENCE);
        connection.setReadTimeout(PATIENCE);
        connection.setUseCaches(false);
        connection.setRequestProperty("User-Agent", "app");
        // Or Android unpacks it on the way, and the size is another one than we signed.
        connection.setRequestProperty("Accept-Encoding", "identity");
        try {
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("The site says " + status);
            long end = SystemClock.elapsedRealtime() + TOO_LONG;
            return new FilterInputStream(connection.getInputStream()) {
                @Override
                public int read(byte[] bytes, int from, int most) throws IOException {
                    if (SystemClock.elapsedRealtime() > end) throw new IOException("It takes too long");
                    return super.read(bytes, from, most);
                }

                @Override
                public void close() throws IOException {
                    super.close();
                    connection.disconnect();
                }
            };
        } catch (IOException | RuntimeException problem) {
            connection.disconnect();
            throw problem;
        }
    }
}
