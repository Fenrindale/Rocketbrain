'use strict';

// Annotations that belong to the type (runtime/java-layout: Marks, Wraps, Frame): @Nullable and @NotNull of JetBrains, @Nullable and @NonNull of JSpecify stay on the line of the type, all others get a line
// of their own. What is expected was seen in IntelliJ IDEA 2026.3; the code is Rocketbrain's own.

const { layoutCases } = require('./helpers/java-layout-cases');

layoutCases('Annotations of the type', [
  { name: 'methods and fields', code: `import org.jetbrains.annotations.*;

class Shop {
@Nullable String a() { }
@NotNull String b;
@Nullable String c;
@Nullable
String d() { }
}
`, to: `
import org.jetbrains.annotations.*;

class Shop {
    @Nullable String a() {
    }

    @NotNull String b;
    @Nullable String c;

    @Nullable
    String d() {
    }
}
` },
  { name: 'those of JSpecify', code: `import org.jspecify.annotations.Nullable;
import org.jspecify.annotations.NonNull;

class Shop {
@Nullable String a() { }
@NonNull String b() { }
@NotNull String c() { }
}
`, to: `
import org.jspecify.annotations.Nullable;
import org.jspecify.annotations.NonNull;

class Shop {
    @Nullable String a() {
    }

    @NonNull String b() {
    }

    @NotNull
    String c() {
    }
}
` },
  { name: 'the same names without an import', code: `class Shop {
@Nullable String a() { }
@NotNull String b() { }
}
`, to: `
class Shop {
    @Nullable
    String a() {
    }

    @NotNull
    String b() {
    }
}
` },
  { name: 'the same names from elsewhere', code: `import shop.Nullable;

class Shop {
@Nullable String a() { }
}
`, to: `
import shop.Nullable;

class Shop {
    @Nullable
    String a() {
    }
}
` },
  { name: 'a static import does not count', code: `import static org.jetbrains.annotations.*;

class Shop {
@Nullable String a() { }
}
`, to: `
import static org.jetbrains.annotations.*;

class Shop {
    @Nullable
    String a() {
    }
}
` },
  { name: 'the whole name', code: `class Shop {
@org.jetbrains.annotations.Nullable String a() { }
@org.jspecify.annotations.NonNull String b() { }
@org.jspecify.annotations.NotNull String c() { }
}
`, to: `
class Shop {
    @org.jetbrains.annotations.Nullable String a() {
    }

    @org.jspecify.annotations.NonNull String b() {
    }

    @org.jspecify.annotations.NotNull
    String c() {
    }
}
` },
  { name: 'with others before and behind it', code: `import org.jetbrains.annotations.*;

class Shop {
@Override @Nullable String a() { }
@Nullable @Override String b() { }
@Deprecated @Override @Nullable public String c() { }
@Nullable public String d() { }
public @Nullable String e() { }
}
`, to: `
import org.jetbrains.annotations.*;

class Shop {
    @Override
    @Nullable String a() {
    }

    @Nullable
    @Override
    String b() {
    }

    @Deprecated
    @Override
    @Nullable
    public String c() {
    }

    @Nullable
    public String d() {
    }

    public @Nullable String e() {
    }
}
` },
  { name: 'behind the types of a method', code: `import org.jetbrains.annotations.*;

class Shop {
public <T extends Tea> @Nullable T a() { }
@Override <T> @NotNull T b() { }
@Nullable <T> T c() { }
}
`, to: `
import org.jetbrains.annotations.*;

class Shop {
    public <T extends Tea> @Nullable T a() {
    }

    @Override
    <T> @NotNull T b() {
    }

    @Nullable <T> T c() {
    }
}
` },
  { name: 'with a comment', code: `import org.jetbrains.annotations.*;

class Shop {
@Nullable /* one */ String a() { }
@Nullable // two
String b() { }
/** Three. */ @Nullable String c() { }
}
`, to: `
import org.jetbrains.annotations.*;

class Shop {
    @Nullable /* one */ String a() {
    }

    @Nullable // two
    String b() {
    }

    /**
     * Three.
     */
    @Nullable String c() {
    }
}
` },
  { name: 'parameters, components and variables', code: `import org.jetbrains.annotations.*;

record Tea(@Nullable String a, @Deprecated String b) {
}

class Shop {
void sell(@Nullable String a, @NotNull final String b, @Deprecated String c) {
@Nullable String d = a;
@Deprecated String e = b;
}
}
`, to: `
import org.jetbrains.annotations.*;

record Tea(@Nullable String a, @Deprecated String b) {
}

class Shop {
    void sell(@Nullable String a, @NotNull final String b, @Deprecated String c) {
        @Nullable String d = a;
        @Deprecated String e = b;
    }
}
` },
  { name: 'parameters that get a line for each annotation', style: { PARAMETER_ANNOTATION_WRAP: 2 }, code: `import org.jetbrains.annotations.*;

class Shop {
void sell(@Nullable String a, @Deprecated String b, @Deprecated @NotNull String c) {
}
}
`, to: `
import org.jetbrains.annotations.*;

class Shop {
    void sell(@Nullable String a,
              @Deprecated
              String b,
              @Deprecated
              @NotNull String c) {
    }
}
` },
  { name: 'classes and constants of an enum', code: `import org.jetbrains.annotations.*;

@Nullable class Shop {
}

enum Size {
@Nullable BIG, @Deprecated SMALL
}
`, to: `
import org.jetbrains.annotations.*;

@Nullable class Shop {
}

enum Size {
    @Nullable BIG, @Deprecated SMALL
}
` },
  { name: 'blank lines around annotated fields', style: { BLANK_LINES_AROUND_FIELD_WITH_ANNOTATIONS: 1 }, code: `import org.jetbrains.annotations.*;

class Shop {
@Nullable String a;
@Nullable String b;
String c;
@Deprecated String d;
String e;
}
`, to: `
import org.jetbrains.annotations.*;

class Shop {
    @Nullable String a;
    @Nullable String b;
    String c;

    @Deprecated
    String d;
    String e;
}
` },
  { name: 'no line breaks are kept', style: { KEEP_LINE_BREAKS: false }, code: `import org.jetbrains.annotations.*;

class Shop {
@Nullable
String a;
@Deprecated
@Nullable
String b() { }
}
`, to: `
import org.jetbrains.annotations.*;

class Shop {
    @Nullable String a;

    @Deprecated
    @Nullable String b() {
    }
}
` },
  { name: 'a long line', style: { METHOD_ANNOTATION_WRAP: 1, RIGHT_MARGIN: 40 }, code: `import org.jetbrains.annotations.*;

class Shop {
@Nullable String allGoods(String first, String second) { }
@Deprecated @Nullable String more() { }
}
`, to: `
import org.jetbrains.annotations.*;

class Shop {
    @Nullable String allGoods(String first, String second) {
    }

    @Deprecated
    @Nullable String more() {
    }
}
` },
]);
