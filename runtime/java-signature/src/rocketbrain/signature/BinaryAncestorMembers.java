package rocketbrain.signature;

import java.io.File;
import java.io.IOException;
import java.lang.classfile.ClassFile;
import java.lang.constant.MethodTypeDesc;
import java.lang.reflect.AccessFlag;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.jar.JarFile;
import java.util.regex.Pattern;
import java.util.zip.ZipFile;

import static rocketbrain.signature.SignatureInspector.object;

/** Reads declared member flags from exact imported class entries without loading classes. */
final class BinaryAncestorMembers {
    private static final int CLASS_BYTES=2*1024*1024;
    private static final Pattern BINARY_NAME=Pattern.compile(
        "\\p{javaJavaIdentifierStart}\\p{javaJavaIdentifierPart}*(?:\\.\\p{javaJavaIdentifierStart}\\p{javaJavaIdentifierPart}*)+");

    private BinaryAncestorMembers() {}

    static List<Map<String,Object>> inspect(String classpath,List<String> targets) throws IOException {
        String[] entries=classpath.split(Pattern.quote(File.pathSeparator),-1);
        var results=new ArrayList<Map<String,Object>>();
        for (String target:targets) {
            String[] parts=target.split("\t",-1);
            if (parts.length!=2 || !BINARY_NAME.matcher(parts[1]).matches()) {
                throw new IllegalArgumentException("Use an exact Java binary ancestor name.");
            }
            int archive=Integer.parseInt(parts[0]);
            if (archive<0 || archive>=entries.length) throw new IllegalArgumentException("Unknown Java ancestor archive.");
            String name=parts[1],entry=name.replace('.','/')+".class";
            var members=inspectArchive(Path.of(entries[archive]),entry);
            if (members!=null) results.add(object("name",name,"archive",archive,"members",members));
        }
        return results;
    }

    private static List<Map<String,Object>> inspectArchive(Path archive,String entry) throws IOException {
        try (var jar=new JarFile(archive.toFile(),false,ZipFile.OPEN_READ,Runtime.version())) {
            var row=jar.getJarEntry(entry);
            if (row==null || !row.getRealName().equals(entry) || row.getSize()<=0 || row.getSize()>CLASS_BYTES) return null;
            try (var input=jar.getInputStream(row)) {
                byte[] data=input.readNBytes(CLASS_BYTES+1);
                if (data.length!=row.getSize()) return null;
                var model=ClassFile.of().parse(data);
                if (!(model.thisClass().asInternalName()+".class").equals(entry) ||
                    model.fields().size()+model.methods().size()>1000) return null;
                var members=new ArrayList<Map<String,Object>>();
                for (var field:model.fields()) {
                    var flags=field.flags();
                    if (flags.has(AccessFlag.SYNTHETIC)) continue;
                    members.add(object("kind","field","name",field.fieldName().stringValue(),"static",flags.has(AccessFlag.STATIC),
                        "protected",flags.has(AccessFlag.PROTECTED)));
                }
                for (var method:model.methods()) {
                    var flags=method.flags();
                    String name=method.methodName().stringValue();
                    if (name.startsWith("<") || flags.has(AccessFlag.SYNTHETIC) || flags.has(AccessFlag.BRIDGE)) continue;
                    int arity=MethodTypeDesc.ofDescriptor(method.methodType().stringValue()).parameterCount();
                    members.add(object("kind","method","name",name,"static",flags.has(AccessFlag.STATIC),
                        "protected",flags.has(AccessFlag.PROTECTED),"arity",arity));
                }
                return members;
            }
        } catch (IllegalArgumentException brokenClass) {
            return null;
        }
    }
}
