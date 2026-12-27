'use strict';

// Java that somebody is still typing: what lacks tears nothing apart, and nothing around it stays without its layout. The texts to the right are those of IntelliJ IDEA 2026.3.

const { layoutCases } = require('./helpers/java-layout-cases');

layoutCases('code that lacks something', [
  { name: 'operators without their left side among the arguments of a call', code: `class Shop {
    Shop(int tea) {
        super(tea, >>= 1);
        this( >>> 2);
        pour(tea, >>> 2);
        pour( >> 2);
        pour(tea,>= 2,cup);
        pour(>);
        pour(<=2);
        pour( tea,==2);
        pour(tea, &&cup);
        pour(tea,::cup);
        pour(tea,
>> 2);
        new Cup(>>2){
int size;
};
        till.pour(>>tea).pour(1 ,2);
    }
}
`, to: `
class Shop {
    Shop(int tea) {
        super(tea, >>= 1);
        this( >>> 2);
        pour(tea, >>> 2);
        pour( >> 2);
        pour(tea, >= 2, cup);
        pour( >);
        pour( <= 2);
        pour(tea, == 2);
        pour(tea, && cup);
        pour(tea,::cup);
        pour(tea,
                >> 2);
        new Cup( >> 2){
            int size;
        }
        ;
        till.pour( >> tea).pour(1, 2);
    }
}
` },
  { name: 'operators without a side in other places', code: `class Shop {
    int[] sizes;
    void pour(int tea) {
        tea>>=;
        tea = = 2;
        tea+= +=2;
        tea = cup ? 1 :>>2;
        int[] all = {1,== 2,3};
        sizes[>>2]  = 1;
    }
}
`, to: `
class Shop {
    int[] sizes;

    void pour(int tea) {
        tea >>= ;
        tea = = 2;
        tea += += 2;
        tea = cup ? 1 : >> 2;
        int[] all = {1, == 2, 3};
        sizes[ >> 2]  =1;
    }
}
` },
  { name: 'the sign that closes a type twice', code: `class Shop {
    void pour() {
        List<String>>  names = all( );
        Map<String,List<Cup>>>   cups;
        int size=1;
    }
}
`, to: `
class Shop {
    void pour() {
        List<String>>names = all();
        Map<String, List<Cup>>>cups;
        int size = 1;
    }
}
` },
  { name: 'a declaration without its end above parentheses', code: `class Shop {
    void pour(Object cup) {
        int size // of the cup
        ((Tea) cup).pour();
        String name /* of the tea */
        (cup).pour(1 ,2);
    }
}
`, to: `
class Shop {
    void pour(Object cup) {
        int size // of the cup
        ((Tea) cup).pour();
        String name /* of the tea */
        (cup).pour(1, 2);
    }
}
` },
  { name: 'comments behind an open parenthesis', code: `class Shop {
    void pour() {
        fill(/* the first
cup */ /// the second
    }
}
`, to: `
class Shop {
    void pour() {
        fill(/* the first
cup */ /// the second
    }
}
` },
  { name: 'a comment before the dot that nothing follows yet', code: `class Shop {
    void pour() {
        cups /* all of them */ .
    }
    void fill() {
        cups.all() /** clean ones */ .
    }
    int size=1;
}
`, to: `
class Shop {
    void pour() {
        cups /* all of them */.
    }

    void fill() {
        cups.all() /** clean ones */.
    }

    int size = 1;
}
` },
  { name: 'fields in columns, the last one without its end', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop {
    int tea,

    milk/* cold */
}
`, to: `
class Shop {
    int tea,

    milk/* cold */
}
` },
  { name: 'the documentation of a type that has no name yet', code: `class Shop {
    /**
     * Fills a cup.
     * @return the size
     * @param tea the tea
     */
    Map<String,

    public int fill(int tea) {
        return tea;
    }
}
`, to: `
class Shop {
    /**
     * Fills a cup.
     * @return the size
     * @param tea the tea
     */
    Map<String,

    public int fill(int tea) {
        return tea;
    }
}
` },
  { name: 'a sign too much behind the types of a class doesn\'t join the one before it', code: `class Shop {
    <T> > void open() {
    }

    <T>   >= void close() {
    }

    int cups<?> > left;
    int all<?> = 1;
}
`, to: `
class Shop {
    <T> >

    void open() {
    }

    <T>   >=

    void close() {
    }

    int cups<?> >left;
    int all<?> =1;
}
` },
]);

layoutCases('a first line that a shell reads', [
  { name: 'a first line for the shell', code: `#!/usr/bin/java --source   25
class Shop{int tea;}
`, to: `
#!/usr/bin/java --source   25
class Shop {
    int tea;
}
` },
  { name: 'a first line for the shell and a method', code: `#!/usr/bin/java --source   25
  void main(){pour( );}
int tea;
`, to: `
#!/usr/bin/java --source   25
void main() {
    pour();
}

int tea;
` },
  { name: 'a first line for the shell above imports and with signs in it', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 40 }, code: `#!/usr/bin/java a  <b>= {( " /* the words go on behind the margin
import java.util.List;
class Shop{}
`, to: `
#!/usr/bin/java a  <b>= {( " /* the words go on behind the margin

import java.util.List;

class Shop {
}
` },
]);
