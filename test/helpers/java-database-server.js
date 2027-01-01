'use strict';

const fs = require('node:fs/promises');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

// A server of H2, HSQLDB or Derby in a Java process of its own on 127.0.0.1, with TLS where a certificate is given. It ends with its input.
const source = `import java.io.*; import java.net.InetAddress; import java.nio.file.*; import java.security.*; import java.security.cert.*;
import java.security.cert.Certificate; import java.security.spec.*; import java.sql.*; import java.util.*;
class DatabaseServer {
  static byte[] pem(String file) throws Exception { return Base64.getMimeDecoder().decode(Files.readString(Path.of(file)).replaceAll("-----[^-]+-----", "")); }
  static Object call(Object on, String name, Object... values) throws Exception {
    for (var method : on.getClass().getMethods()) if (method.getName().equals(name) && method.getParameterCount() == values.length) return method.invoke(on, values);
    throw new NoSuchMethodException(name);
  }
  static void table(String url, String user, String password) throws Exception {
    try (Connection c = DriverManager.getConnection(url, user, password); Statement s = c.createStatement()) {
      s.execute("CREATE TABLE BOOKS (ID INTEGER NOT NULL PRIMARY KEY, TITLE VARCHAR(80))");
      s.execute("INSERT INTO BOOKS VALUES (1, 'One')"); s.execute("INSERT INTO BOOKS VALUES (2, 'Two')");
    }
  }
  public static void main(String[] args) throws Exception {
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
    String kind = args[0], folder = args[2].replace('\\\\', '/'), password = in.readLine(); int port = Integer.parseInt(args[1]); boolean tls = args.length > 3;
    if (tls) {
      KeyStore store = KeyStore.getInstance("PKCS12"); store.load(null, null); char[] secret = password.toCharArray();
      store.setKeyEntry("server", KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(pem(args[4]))), secret,
        new Certificate[] { CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(pem(args[3]))) });
      try (OutputStream out = Files.newOutputStream(Path.of(folder, "server.p12"))) { store.store(out, secret); }
      System.setProperty("javax.net.ssl.keyStore", folder + "/server.p12"); System.setProperty("javax.net.ssl.keyStorePassword", password);
    }
    if (kind.equals("h2")) {
      System.setProperty("h2.bindAddress", "127.0.0.1");
      table("jdbc:h2:file:" + folder + "/books", "SA", password);
      List<String> options = new ArrayList<>(List.of("-tcpPort", "" + port, "-baseDir", folder)); if (tls) options.add("-tcpSSL");
      call(Class.forName("org.h2.tools.Server").getMethod("createTcpServer", String[].class).invoke(null, (Object) options.toArray(new String[0])), "start");
    } else if (kind.equals("hsqldb")) {
      table("jdbc:hsqldb:file:" + folder + "/books;shutdown=true", "SA", "");
      Object server = Class.forName("org.hsqldb.server.Server").getConstructor().newInstance();
      call(server, "setNoSystemExit", true); call(server, "setSilent", true); call(server, "setAddress", "127.0.0.1"); call(server, "setPort", port);
      if (tls) call(server, "setTls", true);
      call(server, "setDatabaseName", 0, "books"); call(server, "setDatabasePath", 0, "file:" + folder + "/books"); call(server, "start");
    } else {
      System.setProperty("derby.system.home", folder); System.setProperty("derby.stream.error.field", "java.lang.System.err");
      if (tls) System.setProperty("derby.drda.sslMode", "basic");
      table("jdbc:derby:books;create=true", "APP", password);
      Object server = Class.forName("org.apache.derby.drda.NetworkServerControl").getConstructor(InetAddress.class, int.class).newInstance(InetAddress.getByName("127.0.0.1"), port);
      server.getClass().getMethod("start", PrintWriter.class).invoke(server, (Object) null);
    }
    System.out.println("READY"); System.out.flush();
    in.readLine(); System.exit(0);
  }
}`;

const freePort = () => new Promise((resolve, reject) => { const server = net.createServer(); server.once('error', reject); server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); }); });
const answers = port => new Promise(resolve => { const socket = net.connect({ host: '127.0.0.1', port }); socket.once('connect', () => { socket.destroy(); resolve(true); }); socket.once('error', () => resolve(false)); });

/** { kind, jars, folder, password, cert, key }: \`cert\` and \`key\` are files. Gives { port, close() }. */
async function startJavaDatabase({ javaHome, kind, jars, folder, password, cert, key }) {
  await fs.mkdir(folder, { recursive: true });
  const file = path.join(folder, 'DatabaseServer.java'), port = await freePort();
  await fs.writeFile(file, source);
  const child = spawn(path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), ['-Xmx128m', '-Duser.language=en', '--class-path', jars.join(path.delimiter), '--source', '25', file, kind, String(port), folder, ...cert ? [cert, key] : []],
    { cwd: folder, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  const ended = new Promise(resolve => child.once('close', resolve));
  child.stdin.on('error', () => {});
  child.stderr.on('data', chunk => { said = (said + chunk).slice(-3000); });
  child.stdin.write(password + '\n');
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Error(`${kind} did not start. ${said}`)); }, 40000);
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; if (output.includes('READY')) { clearTimeout(timer); resolve(); } });
    child.once('close', () => { clearTimeout(timer); reject(Error(`${kind} ended. ${said}`)); });
  });
  for (let turn = 0; turn < 200 && !await answers(port); turn++) await new Promise(resolve => setTimeout(resolve, 50));
  return { port, said: () => said, async close() { child.stdin.end('\n'); const timer = setTimeout(() => child.kill('SIGKILL'), 5000); await ended; clearTimeout(timer); } };
}

module.exports = { startJavaDatabase };
