import static java.nio.file.StandardOpenOption.APPEND;
import static java.nio.file.StandardOpenOption.CREATE;

import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsServer;
import java.io.FileInputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/**
 * The site with new versions, for the tests. It gives the files in a folder. With a file `cut` there, every other file than
 * `latest` ends halfway. With a file `elsewhere` it sends everyone away.
 *   java Site.java /tmp/site site.p12 password
 */
class Site {

    /** Every file that someone asked for. */
    private static final Path ASKED = Path.of("/tmp/site-asked");

    public static void main(String[] words) throws Exception {
        Path folder = Path.of(words[0]);
        char[] password = words[2].toCharArray();
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (FileInputStream file = new FileInputStream(words[1])) {
            store.load(file, password);
        }
        KeyManagerFactory keys = KeyManagerFactory.getInstance("PKIX");
        keys.init(store, password);
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(keys.getKeyManagers(), null, null);
        HttpsServer server = HttpsServer.create(new InetSocketAddress("127.0.0.1", 8443), 0);
        server.setHttpsConfigurator(new HttpsConfigurator(context));
        server.createContext("/", exchange -> {
            String name = exchange.getRequestURI().getPath().substring(1);
            Path file = folder.resolve(name);
            Files.writeString(ASKED, name + "\n", CREATE, APPEND);
            if (Files.exists(folder.resolve("elsewhere")) && !name.startsWith("moved-")) {
                exchange.getResponseHeaders().add("Location", "/moved-" + name);
                exchange.sendResponseHeaders(302, -1);
            } else if (!Files.isRegularFile(file)) {
                exchange.sendResponseHeaders(404, -1);
            } else {
                byte[] bytes = Files.readAllBytes(file);
                boolean isCut = Files.exists(folder.resolve("cut")) && !name.equals("latest");
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes, 0, isCut ? bytes.length / 2 : bytes.length);
                if (isCut) throw new IOException("Cut off");
            }
            exchange.close();
        });
        server.start();
    }
}
