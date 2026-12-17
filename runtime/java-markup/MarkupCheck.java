import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.io.StringReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import javax.xml.XMLConstants;
import javax.xml.parsers.SAXParserFactory;
import javax.xml.transform.ErrorListener;
import javax.xml.transform.SourceLocator;
import javax.xml.transform.TransformerException;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.stream.StreamResult;
import javax.xml.transform.stream.StreamSource;
import javax.xml.validation.SchemaFactory;
import org.xml.sax.ErrorHandler;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.SAXParseException;
import org.xml.sax.XMLReader;
import org.xml.sax.ext.DefaultHandler2;

/**
 * Checks an XML document against its DTD or its XML Schema, or checks an XML Schema itself, with the validator of the JDK. Only files
 * of this computer are read: a schema that stands elsewhere is named, and the document is then checked for its form alone. The only
 * argument is a file of two lines, the kind ("document" or "schema") and the path. Each finding is a line of text: the weight, the
 * line, the column, the address of the file and the message, with tabs between them. The kind "transform" writes a document anew with
 * an XSL template: the template and the file to write are the two lines that follow.
 */
public final class MarkupCheck {
    private static final int MOST = 1000;
    private static final String XERCES = "http://apache.org/xml/features/";
    private final PrintWriter out;
    private int count;

    private MarkupCheck(PrintWriter out) { this.out = out; }

    public static void main(String[] arguments) throws Exception {
        List<String> request = Files.readAllLines(Path.of(arguments[0]), StandardCharsets.UTF_8);
        Path file = Path.of(request.get(1));
        try (PrintWriter out = new PrintWriter(new OutputStreamWriter(System.out, StandardCharsets.UTF_8))) {
            MarkupCheck check = new MarkupCheck(out);
            if (request.get(0).equals("transform")) check.transform(file, Path.of(request.get(2)), Path.of(request.get(3)));
            else if (request.get(0).equals("schema")) check.schema(file);
            else check.document(file);
            out.print("end\n");
        }
    }

    private void schema(Path file) throws Exception {
        SchemaFactory factory = SchemaFactory.newInstance(XMLConstants.W3C_XML_SCHEMA_NS_URI);
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setFeature(XERCES + "validation/schema-full-checking", true);
        factory.setProperty(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "file");
        factory.setProperty(XMLConstants.ACCESS_EXTERNAL_DTD, "file");
        Findings findings = new Findings();
        factory.setErrorHandler(findings);
        try { factory.newSchema(new StreamSource(file.toUri().toASCIIString())); } catch (SAXException error) { findings.last(error); }
    }

    // The template may name other files of this computer, and calls no Java.
    private void transform(Path file, Path template, Path target) throws Exception {
        TransformerFactory factory = TransformerFactory.newInstance();
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET, "file");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "file");
        Slips slips = new Slips();
        factory.setErrorListener(slips);
        try {
            var transformer = factory.newTransformer(new StreamSource(template.toUri().toASCIIString()));
            transformer.setErrorListener(slips);
            transformer.transform(new StreamSource(file.toUri().toASCIIString()), new StreamResult(target.toFile()));
        } catch (TransformerException error) { if (!slips.any) slips.tell(error); }
    }

    private final class Slips implements ErrorListener {
        private boolean any;
        private void tell(TransformerException error) {
            any = true;
            SourceLocator at = error.getLocator();
            say("error", at == null ? 1 : at.getLineNumber(), at == null ? 1 : at.getColumnNumber(), at == null ? "" : at.getSystemId(), String.valueOf(error.getMessage()));
        }
        @Override public void warning(TransformerException error) { }
        @Override public void error(TransformerException error) { tell(error); }
        @Override public void fatalError(TransformerException error) throws TransformerException { tell(error); throw error; }
    }

    private void document(Path file) throws Exception {
        Remote remote = new Remote();
        Findings findings = new Findings();
        if (!read(file, true, remote, findings)) {
            say("warning", 1, 1, file.toUri().toASCIIString(), "The document was not checked against " + remote.address + ": only files of this computer are read.");
            read(file, false, new Remote(), findings);
        }
    }

    // False when the document needs a file from elsewhere.
    private boolean read(Path file, boolean validate, Remote remote, Findings findings) throws Exception {
        SAXParserFactory factory = SAXParserFactory.newInstance();
        factory.setNamespaceAware(true);
        XMLReader reader = factory.newSAXParser().getXMLReader();
        reader.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        if (validate) {
            reader.setFeature("http://xml.org/sax/features/validation", true);
            reader.setFeature(XERCES + "validation/dynamic", true);
            reader.setFeature(XERCES + "validation/schema", true);
            reader.setFeature(XERCES + "validation/schema-full-checking", true);
        } else reader.setFeature(XERCES + "nonvalidating/load-external-dtd", false);
        Findings own = validate ? new Findings(true) : findings;
        reader.setEntityResolver(validate ? remote : new Nothing());
        reader.setErrorHandler(own);
        try { reader.parse(new InputSource(file.toUri().toASCIIString())); }
        catch (SAXException | IOException error) { if (remote.address == null) own.last(error); }
        if (remote.address != null) return false;
        if (validate) own.tell(findings);
        return true;
    }

    private void say(String weight, int line, int column, String file, String message) {
        if (++count > MOST) return;
        out.print(weight + "\t" + Math.max(1, line) + "\t" + Math.max(1, column) + "\t" + (file == null ? "" : file) + "\t" + message.replaceAll("\\s+", " ") + "\n");
    }

    private final class Findings implements ErrorHandler {
        private record Finding(String weight, int line, int column, String file, String message) { }
        private final List<Finding> kept;
        private boolean fatal;

        Findings() { this(false); }
        Findings(boolean keep) { kept = keep ? new java.util.ArrayList<>() : null; }

        private void add(String weight, SAXParseException error) {
            Finding finding = new Finding(weight, error.getLineNumber(), error.getColumnNumber(), error.getSystemId(), String.valueOf(error.getMessage()));
            if (kept == null) tell(finding); else if (kept.size() < MOST) kept.add(finding);
        }
        private void tell(Finding finding) { say(finding.weight, finding.line, finding.column, finding.file, finding.message); }
        void tell(Findings other) { kept.forEach(other::tell); }
        // What ended the reading, unless it was told already.
        void last(Exception error) {
            if (fatal) return;
            if (error instanceof SAXParseException parse) add("error", parse);
            else { Finding finding = new Finding("error", 1, 1, "", String.valueOf(error.getMessage())); if (kept == null) tell(finding); else kept.add(finding); }
        }
        @Override public void warning(SAXParseException error) { add("warning", error); }
        @Override public void error(SAXParseException error) { add("error", error); }
        @Override public void fatalError(SAXParseException error) { fatal = true; add("error", error); }
    }

    private static final class Remote extends DefaultHandler2 {
        private String address;
        @Override public InputSource resolveEntity(String name, String publicId, String baseUri, String systemId) throws IOException {
            if (systemId == null) return null;
            URI uri;
            try { uri = baseUri == null ? URI.create(systemId) : URI.create(baseUri).resolve(systemId); } catch (IllegalArgumentException error) { return null; }
            if (!"file".equalsIgnoreCase(uri.getScheme()) || uri.getAuthority() != null && !uri.getAuthority().isEmpty()) { address = uri.toString(); throw new IOException(address); }
            return null;
        }
    }
    private static final class Nothing extends DefaultHandler2 {
        @Override public InputSource resolveEntity(String name, String publicId, String baseUri, String systemId) { return new InputSource(new StringReader("")); }
    }
}
