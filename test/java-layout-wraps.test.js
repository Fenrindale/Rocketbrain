'use strict';

// Lines that are broken and columns that stand below each other in the Java layout (runtime/java-layout: Wraps, Columns, Engine). What is expected was seen in IntelliJ IDEA 2026.3;
// the code is Rocketbrain's own.

const { layoutCases } = require('./helpers/java-layout-cases');

layoutCases('arguments and parameters', [
  { name: 'nothing is broken with the usual settings', code: 'class A{void a(){order(first,second,third,fourth(fifth,sixth),seventh,eighth,ninth,tenth,eleventh,twelfth,thirteenth);}}', to: `
class A {
    void a() {
        order(first, second, third, fourth(fifth, sixth), seventh, eighth, ninth, tenth, eleventh, twelfth, thirteenth);
    }
}` },
  { name: 'wrapped where the margin is passed', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 1 }, code: 'class A{void a(){order(first,second,third,fourth(fifth,sixth),seventh);}}', to: `
class A {
    void a() {
        order(first, second, third,
                fourth(fifth, sixth),
                seventh);
    }
}` },
  { name: 'chopped when they are too long', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 5 }, code: 'class A{void a(){order(first,second,third,fourth(fifth,sixth),seventh);}}', to: `
class A {
    void a() {
        order(first,
                second,
                third,
                fourth(fifth, sixth),
                seventh);
    }
}` },
  { name: 'always', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 2 }, code: 'class A{void a(){order(first,second,third,fourth(fifth,sixth),seventh);}}', to: `
class A {
    void a() {
        order(first,
                second,
                third,
                fourth(fifth,
                        sixth),
                seventh);
    }
}` },
  { name: 'with the parentheses on lines of their own', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: 'class A{void a(){order(first,second,third,fourth(fifth,sixth),seventh);}}', to: `
class A {
    void a() {
        order(
                first,
                second,
                third,
                fourth(fifth, sixth),
                seventh
        );
    }
}` },
  { name: 'the inner list goes first', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 1, PREFER_PARAMETERS_WRAP: true }, code: 'class A{void a(){order(first,second,third,fourth(fifth,sixth),seventh);}}', to: `
class A {
    void a() {
        order(first, second, third,
                fourth(fifth, sixth),
                seventh);
    }
}` },
  { name: 'parameters', style: { RIGHT_MARGIN: 40, METHOD_PARAMETERS_WRAP: 5, THROWS_LIST_WRAP: 1, THROWS_KEYWORD_WRAP: 1 }, code: 'class A{void order(int first,int second,String third,List<String>fourth)throws IOException,Failure{}}', to: `
class A {
    void order(int first,
               int second,
               String third,
               List<String> fourth)
            throws IOException,
            Failure {
    }
}` },
  { name: 'parameters with the parentheses on lines of their own', style: { RIGHT_MARGIN: 40, METHOD_PARAMETERS_WRAP: 1, METHOD_PARAMETERS_LPAREN_ON_NEXT_LINE: true, METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: 'class A{void order(int first,int second,String third,List<String>fourth){}}', to: `
class A {
    void order(
            int first, int second,
            String third,
            List<String> fourth
    ) {
    }
}` },
  { name: 'components of a record', style: { RIGHT_MARGIN: 40, RECORD_COMPONENTS_WRAP: 5 }, code: 'record Order(int first,int second,String third,List<String>fourth){}', to: `
record Order(int first,
             int second,
             String third,
             List<String> fourth) {
}` },
  { name: 'components of a record on lines of their own', style: { RIGHT_MARGIN: 40, RECORD_COMPONENTS_WRAP: 2, NEW_LINE_AFTER_LPAREN_IN_RECORD_HEADER: true, RPAREN_ON_NEW_LINE_IN_RECORD_HEADER: true }, code: 'record Order(int first,int second,String third){}', to: `
record Order(
        int first,
        int second,
        String third
) {
}` },
  { name: 'a call within a call within a call', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 1 }, code: 'class A{void a(){one(two(three(four,five,six),seven,eight),nine,ten,eleven);}}', to: `
class A {
    void a() {
        one(two(three(four, five, six),
                        seven, eight), nine,
                ten, eleven);
    }
}` },
]);

layoutCases('chains, operators and the others', [
  { name: 'a chain is chopped', style: { RIGHT_MARGIN: 40, METHOD_CALL_CHAIN_WRAP: 5 }, code: 'class A{void a(){shop.goods().filter(x->x.isOpen()).map(Item::name).toList();}}', to: `
class A {
    void a() {
        shop.goods()
                .filter(x -> x.isOpen())
                .map(Item::name)
                .toList();
    }
}` },
  { name: 'a chain is wrapped', style: { RIGHT_MARGIN: 40, METHOD_CALL_CHAIN_WRAP: 1 }, code: 'class A{void a(){shop.goods().filter(x->x.isOpen()).map(Item::name).toList();}}', to: `
class A {
    void a() {
        shop.goods()
                .filter(x -> x.isOpen())
                .map(Item::name)
                .toList();
    }
}` },
  { name: 'the first call too', style: { RIGHT_MARGIN: 40, METHOD_CALL_CHAIN_WRAP: 5, WRAP_FIRST_METHOD_IN_CALL_CHAIN: true }, code: 'class A{void a(){shop.goods().filter(x->x.isOpen()).map(Item::name).toList();}}', to: `
class A {
    void a() {
        shop
                .goods()
                .filter(x -> x.isOpen())
                .map(Item::name)
                .toList();
    }
}` },
  { name: 'the semicolon of a chain on a line of its own', style: { WRAP_SEMICOLON_AFTER_CALL_CHAIN: true }, code: `class A{void a(){shop.goods()
.filter(b)
.map(c)
.toList();}}`, to: `
class A {
    void a() {
        shop.goods()
                .filter(b)
                .map(c)
                .toList()
        ;
    }
}` },
  { name: 'calls of a builder', style: { BUILDER_METHODS: 'builder,name,price,build' }, code: 'class A{Object a=Order.builder().name("a").price(3).build();}', to: `
class A {
    Object a = Order.builder()
            .name("a")
            .price(3)
            .build();
}` },
  { name: 'operands behind the sign', style: { RIGHT_MARGIN: 40, BINARY_OPERATION_WRAP: 1 }, code: 'class A{int a=first+second*third+fourth-fifth+sixth;}', to: `
class A {
    int a = first + second * third +
            fourth - fifth + sixth;
}` },
  { name: 'operands with the sign on the next line', style: { RIGHT_MARGIN: 40, BINARY_OPERATION_WRAP: 5, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class A{boolean a=first&&second||third&&fourth&&fifth;}', to: `
class A {
    boolean a = first && second
            || third && fourth && fifth;
}` },
  { name: 'parenthesized operands', style: { RIGHT_MARGIN: 40, BINARY_OPERATION_WRAP: 1, PARENTHESES_EXPRESSION_LPAREN_WRAP: true, PARENTHESES_EXPRESSION_RPAREN_WRAP: true }, code: 'class A{boolean a=(first||second||third||fourth)&&fifth;}', to: `
class A {
    boolean a = (
            first || second || third ||
                    fourth
    ) && fifth;
}` },
  { name: 'a question', style: { RIGHT_MARGIN: 40, TERNARY_OPERATION_WRAP: 5 }, code: 'class A{int a=isOpen()?countOfTheOpenOnes():countOfTheOthers();}', to: `
class A {
    int a = isOpen() ?
            countOfTheOpenOnes() :
            countOfTheOthers();
}` },
  { name: 'a question with its signs on the next line', style: { RIGHT_MARGIN: 40, TERNARY_OPERATION_WRAP: 1, TERNARY_OPERATION_SIGNS_ON_NEXT_LINE: true }, code: 'class A{int a=isOpen()?countOfTheOpenOnes():countOfTheOthers();}', to: `
class A {
    int a = isOpen()
            ? countOfTheOpenOnes()
            : countOfTheOthers();
}` },
  { name: 'an assignment', style: { RIGHT_MARGIN: 40, ASSIGNMENT_WRAP: 1 }, code: 'class A{String theNameOfTheOrder=theNameOfTheOther();void a(){theNameOfTheOrder=theNameOfTheOther();}}', to: `
class A {
    String theNameOfTheOrder =
            theNameOfTheOther();

    void a() {
        theNameOfTheOrder =
                theNameOfTheOther();
    }
}` },
  { name: 'an assignment with its sign on the next line', style: { RIGHT_MARGIN: 40, ASSIGNMENT_WRAP: 1, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true }, code: 'class A{String theNameOfTheOrder=theNameOfTheOther();}', to: `
class A {
    String theNameOfTheOrder
            = theNameOfTheOther();
}` },
  { name: 'an array', style: { RIGHT_MARGIN: 40, ARRAY_INITIALIZER_WRAP: 1 }, code: 'class A{int[]a={1000,2000,3000,4000,5000,6000,7000,8000};}', to: `
class A {
    int[] a = {1000, 2000, 3000, 4000,
            5000, 6000, 7000, 8000};
}` },
  { name: 'an array with its braces on lines of their own', style: { RIGHT_MARGIN: 40, ARRAY_INITIALIZER_WRAP: 5, ARRAY_INITIALIZER_LBRACE_ON_NEXT_LINE: true, ARRAY_INITIALIZER_RBRACE_ON_NEXT_LINE: true }, code: 'class A{int[]a={1000,2000,3000,4000,5000,6000,7000,8000};}', to: `
class A {
    int[] a = {
            1000,
            2000,
            3000,
            4000,
            5000,
            6000,
            7000,
            8000
    };
}` },
  { name: 'a for', style: { RIGHT_MARGIN: 40, FOR_STATEMENT_WRAP: 5, FOR_STATEMENT_LPAREN_ON_NEXT_LINE: true, FOR_STATEMENT_RPAREN_ON_NEXT_LINE: true }, code: 'class A{void a(){for(int first=1000;first<second;first+=third){}}}', to: `
class A {
    void a() {
        for (
                int first = 1000;
                first < second;
                first += third
        ) {
        }
    }
}` },
  { name: 'resources', style: { RIGHT_MARGIN: 40, RESOURCE_LIST_WRAP: 5 }, code: 'class A{void a(){try(var first=open("a");var second=open("b")){}}}', to: `
class A {
    void a() {
        try (var first = open("a");
             var second = open("b")) {
        }
    }
}` },
  { name: 'extends and implements', style: { RIGHT_MARGIN: 40, EXTENDS_LIST_WRAP: 1, EXTENDS_KEYWORD_WRAP: 1 }, code: 'class Order extends Thing implements First,Second,Third{}', to: `
class Order extends Thing
        implements First, Second,
        Third {
}` },
  { name: 'constants of an enum', style: { RIGHT_MARGIN: 40, ENUM_CONSTANTS_WRAP: 1 }, code: 'enum Size{SMALL,MIDDLE,LARGE,VERY_LARGE,HUGE}', to: `
enum Size {
    SMALL, MIDDLE, LARGE, VERY_LARGE,
    HUGE
}` },
  { name: 'constants of an enum, each on its line', style: { RIGHT_MARGIN: 40, ENUM_CONSTANTS_WRAP: 2 }, code: 'enum Size{SMALL,MIDDLE,LARGE;}', to: `
enum Size {
    SMALL,
    MIDDLE,
    LARGE;
}` },
  { name: 'types of a catch', style: { RIGHT_MARGIN: 40, MULTI_CATCH_TYPES_WRAP: 5 }, code: 'class A{void a(){try{}catch(FirstFailure|SecondFailure|Third e){}}}', to: `
class A {
    void a() {
        try {
        } catch (FirstFailure |
                 SecondFailure |
                 Third e) {
        }
    }
}` },
  { name: 'cases of a pattern', style: { RIGHT_MARGIN: 40, DECONSTRUCTION_LIST_WRAP: 5 }, code: 'class A{void a(){if(b instanceof Order(var first,var second,var third)){}}}', to: `
class A {
    void a() {
        if (b instanceof Order(
                var first,
                var second,
                var third
        )) {
        }
    }
}` },
  { name: 'assert', style: { RIGHT_MARGIN: 40, ASSERT_STATEMENT_WRAP: 1 }, code: 'class A{void a(){assert first==second+third:"the first is not right";}}', to: `
class A {
    void a() {
        assert first == second + third :
                "the first is not right";
    }
}` },
  { name: 'modifiers on a line of their own', style: { MODIFIER_LIST_WRAP: true }, code: 'class A{@X public static void a(){}private int b;}', to: `
class A {
    @X
    public static
    void a() {
    }

    private int b;
}` },
  { name: 'annotations stay beside', style: { FIELD_ANNOTATION_WRAP: 0, METHOD_ANNOTATION_WRAP: 0, CLASS_ANNOTATION_WRAP: 0 }, code: 'class A{@X int a;@X void b(@Y int c){@Z int d;}}@X class E{}', to: `
class A {
    @X int a;

    @X void b(@Y int c) {
        @Z int d;
    }
}

@X class E {
}` },
  { name: 'annotations on lines of their own', style: { PARAMETER_ANNOTATION_WRAP: 2, VARIABLE_ANNOTATION_WRAP: 2 }, code: 'class A{@X @Y int a;void b(@X @Y int c,@X int d){@Z int e;}}', to: `
class A {
    @X
    @Y
    int a;

    void b(
            @X
            @Y
            int c,
            @X
            int d) {
        @Z
        int e;
    }
}` },
  { name: 'the only annotation of a field stays beside', style: { DO_NOT_WRAP_AFTER_SINGLE_ANNOTATION: true }, code: 'class A{@X int a;@X @Y int b;}', to: `
class A {
    @X int a;
    @X
    @Y
    int b;
}` },
  { name: 'comments are filled', style: { RIGHT_MARGIN: 40, WRAP_COMMENTS: true }, code: `class A{
// one two three four five six seven eight nine ten
int a;
/* one two three four five six seven eight nine */
int b;}`, to: `
class A {
    // one two three four five six seven eight nine ten
    int a;
    /* one two three four five six seven eight nine */
    int b;
}` },
]);

layoutCases('line breaks of the text', [
  { name: 'are kept', code: `class A{int a=b
+c;void d(){e(f,
g);h
.i()
.j();}}`, to: `
class A {
    int a = b
            + c;

    void d() {
        e(f,
                g);
        h
                .i()
                .j();
    }
}` },
  { name: 'are not kept', style: { KEEP_LINE_BREAKS: false }, code: `class A{int a=b
+c;void d(){e(f,
g);h
.i()
.j();}}`, to: `
class A {
    int a = b + c;

    void d() {
        e(f, g);
        h.i().j();
    }
}` },
  { name: 'the chain of a comment goes on', style: { KEEP_LINE_BREAKS: false }, code: `class A{void d(){h
.i() // one
.j();}}`, to: `
class A {
    void d() {
        h.i() // one
                .j();
    }
}` },
  { name: 'comments of the first column stay there', code: `class A{
//one
// two
int a;
/*three*/}`, to: `
class A {
    //one
// two
    int a;
    /*three*/
}` },
  { name: 'comments of the first column get a depth', style: { KEEP_FIRST_COLUMN_COMMENT: false }, code: `class A{
//one
// two
int a;}`, to: `
class A {
    //one
    // two
    int a;
}` },
]);

layoutCases('columns', [
  { name: 'parameters below each other', code: `class A{void a(int b,
int c){d(e,
f);}}`, to: `
class A {
    void a(int b,
           int c) {
        d(e,
                f);
    }
}` },
  { name: 'parameters with an indent', style: { ALIGN_MULTILINE_PARAMETERS: false }, code: `class A{void a(int b,
int c){d(e,
f);}}`, to: `
class A {
    void a(int b,
            int c) {
        d(e,
                f);
    }
}` },
  { name: 'arguments below each other', style: { ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class A{void a(int b,
int c){d(e,
f);}}`, to: `
class A {
    void a(int b,
           int c) {
        d(e,
          f);
    }
}` },
  { name: 'calls of a chain', style: { ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class A{void a(){b.c().d()
.e()
.f();}}`, to: `
class A {
    void a() {
        b.c().d()
         .e()
         .f();
    }
}` },
  { name: 'operands and questions', style: { ALIGN_MULTILINE_BINARY_OPERATION: true, ALIGN_MULTILINE_TERNARY_OPERATION: true, ALIGN_MULTILINE_PARENTHESIZED_EXPRESSION: true }, code: `class A{int a=b+
c;int d=e?
f:
g;int h=(i+
j);}`, to: `
class A {
    int a = b +
            c;
    int d = e ?
            f :
            g;
    int h = (i +
             j);
}` },
  { name: 'arrays, assignments and lists', style: { ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION: true, ALIGN_MULTILINE_ASSIGNMENT: true, ALIGN_MULTILINE_EXTENDS_LIST: true, ALIGN_MULTILINE_THROWS_LIST: true }, code: `class A extends B implements C,
D{int[]a={1,
2};void b()throws E,
F{c=
d=
e;}}`, to: `
class A extends B implements C,
                             D {
    int[] a = {1,
               2};

    void b() throws E,
                    F {
        c =
        d =
                e;
    }
}` },
  { name: 'fields', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class A{int a=1;private String name="b";
long c;

int other=2;}`, to: `
class A {
            int    a    = 1;
    private String name = "b";
    long c;

    int other = 2;
}` },
  { name: 'variables and assignments', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: 'class A{void a(){int b=1;String name="c";b=3;name="d";}}', to: `
class A {
    void a() {
        int    b    = 1;
        String name = "c";
        b    = 3;
        name = "d";
    }
}` },
  { name: 'simple methods', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true }, code: `class A{int a(){return 1;}
String name(){return "b";}}`, to: `
class A {
    int a()       {return 1;}

    String name() {return "b";}
}` },
  { name: 'text blocks', style: { ALIGN_MULTILINE_TEXT_BLOCKS: true }, code: `class A{String a="""
one
  two
""";}`, to: `
class A {
    String a = """
               one
                 two
               """;
}` },
  { name: 'throws below the method', style: { ALIGN_THROWS_KEYWORD: true }, code: `class A{void a(int b)
throws C{}}`, to: `
class A {
    void a(int b)
    throws C {
    }
}` },
]);

layoutCases('the outer list first, parameters first', [
  { name: 'an argument within an argument', style: { RIGHT_MARGIN: 34, CALL_PARAMETERS_WRAP: 1, PREFER_PARAMETERS_WRAP: true }, code: 'class Shop{int sum=add(price,add(tea,milk),sugar);}', to: `
class Shop {
    int sum = add(price,
            add(tea, milk),
            sugar);
}` },
  { name: 'the arguments before the calls', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 1, METHOD_CALL_CHAIN_WRAP: 1, PREFER_PARAMETERS_WRAP: true }, code: 'class Shop{int sum=shop.goods(tea).prices(milk,sugar);}', to: `
class Shop {
    int sum = shop.goods(tea).prices(
            milk, sugar);
}` },
  { name: 'the calls before the arguments', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 1, METHOD_CALL_CHAIN_WRAP: 1 }, code: 'class Shop{int sum=shop.goods(tea).prices(milk,sugar);}', to: `
class Shop {
    int sum = shop.goods(tea)
            .prices(milk, sugar);
}` },
  { name: 'within another call the calls come first again', style: { RIGHT_MARGIN: 42, CALL_PARAMETERS_WRAP: 1, METHOD_CALL_CHAIN_WRAP: 1, PREFER_PARAMETERS_WRAP: true }, code: 'class Shop{int sum=add(shop.goods(tea).prices(milk,sugar));}', to: `
class Shop {
    int sum = add(shop.goods(tea)
            .prices(milk, sugar));
}` },
  { name: 'the operand and its sign', style: { RIGHT_MARGIN: 30, BINARY_OPERATION_WRAP: 1, CALL_PARAMETERS_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{int sum=price+count(tea,milk,sugar);}', to: `
class Shop {
    int sum =
            price + count(tea,
                    milk,
                    sugar);
}` },
  { name: 'the operand and its sign, as many lines as elements', style: { RIGHT_MARGIN: 30, BINARY_OPERATION_WRAP: 5, CALL_PARAMETERS_WRAP: 5, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{int sum=price+count(tea,milk,sugar);}', to: `
class Shop {
    int sum = price + count(
            tea,
            milk,
            sugar);
}` },
  { name: 'the parenthesis behind a single parameter', style: { RIGHT_MARGIN: 30, METHOD_PARAMETERS_WRAP: 1, METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: 'class Shop{void sellAll(Map<String,Integer> goods){}}', to: `
class Shop {
    void sellAll(
            Map<String, Integer> goods
    ) {
    }
}` },
  { name: 'the parenthesis alone', style: { RIGHT_MARGIN: 36, METHOD_PARAMETERS_WRAP: 1, METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: 'class Shop{void sellAllGoods(int day)throws Closed{}}', to: `
class Shop {
    void sellAllGoods(int day
    ) throws Closed {
    }
}` },
  { name: 'the parenthesis of a record', style: { RIGHT_MARGIN: 40, RECORD_COMPONENTS_WRAP: 1, RPAREN_ON_NEW_LINE_IN_RECORD_HEADER: true }, code: 'class Shop{record Good(List<String> names)implements Sold{}}', to: `
class Shop {
    record Good(List<String> names
    ) implements Sold {
    }
}` },
  { name: 'a new line behind the parenthesis for lists in lists', style: { RIGHT_MARGIN: 36, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: 'class Shop{void sell(){open(first(tea,milk),second(sugar,bread));}}', to: `
class Shop {
    void sell() {
        open(
                first(tea, milk),
                second(sugar, bread)
        );
    }
}` },
  { name: 'the semicolon behind a chain', style: { WRAP_SEMICOLON_AFTER_CALL_CHAIN: true }, code: `class Shop{void sell(){goods.stream()
.map(tea).filter(milk).toList();goods.stream()
.toList();}}`, to: `
class Shop {
    void sell() {
        goods.stream()
                .map(tea).filter(milk).toList()
        ;
        goods.stream()
                .toList();
    }
}` },
  { name: 'a chain needs two calls behind each other', style: { RIGHT_MARGIN: 34, METHOD_CALL_CHAIN_WRAP: 1 }, code: 'class Shop{void sell(){shop.goodsOfTheDay(first,second);shop.goodsOfTheDay(first).sell(second);}}', to: `
class Shop {
    void sell() {
        shop.goodsOfTheDay(first, second);
        shop.goodsOfTheDay(first)
                .sell(second);
    }
}` },
  { name: 'arguments of enum constants', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 1 }, code: 'enum Size{SMALL(1,2),MIDDLE(3,4),LARGE(5,6)}', to: `
enum Size {
    SMALL(1, 2), MIDDLE(3, 4), LARGE(5,
            6)
}` },
]);

layoutCases('columns', [
  { name: 'a closing parenthesis below the opening one', style: { ALIGN_MULTILINE_METHOD_BRACKETS: true }, code: `class Shop{void sell(){shop.sellGoods(tea
+milk
);}}`, to: `
class Shop {
    void sell() {
        shop.sellGoods(tea
                        + milk
                      );
    }
}` },
  { name: 'and behind a short name', style: { ALIGN_MULTILINE_METHOD_BRACKETS: true }, code: `class Shop{void sell(){sell(tea
+milk
);}}`, to: `
class Shop {
    void sell() {
        sell(tea
                + milk
            );
    }
}` },
  { name: 'a field whose type begins a line starts a new group', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, FIELD_ANNOTATION_WRAP: 1 }, code: `class Shop{@Inject Goods goods;
@Inject
int count;
String name;}`, to: `
class Shop {
    @Inject Goods goods;
    @Inject
    int count;
    String name;
}` },
]);

layoutCases('a list in a list, look after look', [
  { name: 'a simple method that gets lines', style: { RIGHT_MARGIN: 33, CALL_PARAMETERS_WRAP: 5, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true }, code: 'class Shop{void sell(){open(shelf(tea));}}', to: `
class Shop {
    void sell() {open(shelf(tea));}
}` },
  { name: 'parentheses with the sign on the next line', style: { RIGHT_MARGIN: 49, BINARY_OPERATION_WRAP: 5, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true, PARENTHESES_EXPRESSION_LPAREN_WRAP: true }, code: 'class Shop{boolean open=(tea||milk||sugar)&&(bread||butter)&&count(shelf)>3;}', to: `
class Shop {
    boolean open = (tea || milk || sugar)
            && (
            bread
                    || butter)
            && count(shelf) > 3;
}` },
  { name: 'annotation, modifier and parameters', style: { RIGHT_MARGIN: 56, METHOD_ANNOTATION_WRAP: 1, METHOD_PARAMETERS_WRAP: 5, PARAMETER_ANNOTATION_WRAP: 1, THROWS_LIST_WRAP: 1, THROWS_KEYWORD_WRAP: 1 }, code: 'class Shop{@Sold public static void sellAll(@Named("tea")int tea,@Named("milk")int milk)throws Closed{}}', to: `
class Shop {
    @Sold
    public static void sellAll(@Named("tea") int tea,
                               @Named("milk") int milk)
            throws Closed {
    }
}` },
  { name: 'resources with calls', style: { RIGHT_MARGIN: 44, RESOURCE_LIST_WRAP: 1, CALL_PARAMETERS_WRAP: 1, RESOURCE_LIST_LPAREN_ON_NEXT_LINE: true }, code: 'class Shop{void sell(){try(var first=open("tea",1);var second=open("milk",2)){sell();}}}', to: `
class Shop {
    void sell() {
        try (
                var first = open("tea", 1);
                var second = open("milk",
                        2)) {
            sell();
        }
    }
}` },
  { name: 'a list with one element and a list within it', style: { RIGHT_MARGIN: 36, CALL_PARAMETERS_WRAP: 5 }, code: 'class Shop{void sell(){open(shelf(tea),first(milk,sugar,bread));}}', to: `
class Shop {
    void sell() {
        open(shelf(tea),
                first(milk,
                        sugar,
                        bread));
    }
}` },
  { name: 'two statements beside each other', style: { RIGHT_MARGIN: 36, CALL_PARAMETERS_WRAP: 1, METHOD_CALL_CHAIN_WRAP: 1 }, code: 'class Shop{void sell(){add(tea,milk);int sum=add(price,add(tea,milk),sugar);}}', to: `
class Shop {
    void sell() {
        add(tea, milk);
        int sum = add(price,
                add(tea, milk),
                sugar);
    }
}` },
  { name: 'the first element stays when its list was broken later', style: { RIGHT_MARGIN: 36, ARRAY_INITIALIZER_WRAP: 5, CALL_PARAMETERS_WRAP: 5 }, code: `class Shop{int[]prices={count(tea,
milk)};}`, to: `
class Shop {
    int[] prices = {count(tea,
            milk)};
}` },
  { name: 'a call in an operand of a question', style: { RIGHT_MARGIN: 36, TERNARY_OPERATION_WRAP: 1, BINARY_OPERATION_WRAP: 1, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{void sell(){int sum=isOpen(tea)?count(milk,sugar)+1:count(bread,butter);}}', to: `
class Shop {
    void sell() {
        int sum = isOpen(tea) ?
                count(milk, sugar) +
                        1 :
                count(bread,
                        butter);
    }
}` },
  { name: 'operands of both kinds', style: { RIGHT_MARGIN: 36, BINARY_OPERATION_WRAP: 1, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{void sell(){assert isOpen(tea)&&milk||sugar||count(shelf.first)&&bread;}}', to: `
class Shop {
    void sell() {
        assert isOpen(tea) &&
                milk || sugar ||
                count(shelf.first) &&
                        bread;
    }
}` },
  { name: 'components of a record with annotations', style: { RIGHT_MARGIN: 36, RECORD_COMPONENTS_WRAP: 5, PARAMETER_ANNOTATION_WRAP: 1, EXTENDS_LIST_WRAP: 1, EXTENDS_KEYWORD_WRAP: 1 }, code: 'class Shop{record Good(@Named("tea")String name,@Priced int price,List<String> shelves)implements Sold{}}', to: `
class Shop {
    record Good(@Named("tea") String name,
                @Priced int price,
                List<String> shelves)
            implements Sold {
    }
}` },
  { name: 'a pattern within a pattern', style: { RIGHT_MARGIN: 36, DECONSTRUCTION_LIST_WRAP: 1, BINARY_OPERATION_WRAP: 1 }, code: 'class Shop{void sell(){if(good instanceof Order(Price(var a,var b),var count,Shelf(var c))){}}}', to: `
class Shop {
    void sell() {
        if (good instanceof Order(
                Price(var a, var b),
                var count,
                Shelf(var c)
        )) {
        }
    }
}` },
  { name: 'constants of an enum with arguments', style: { RIGHT_MARGIN: 36, ENUM_CONSTANTS_WRAP: 5, CALL_PARAMETERS_WRAP: 1 }, code: 'enum Size{SMALL(1,2),MIDDLE(count(3),4),LARGE(5,6);int a;}', to: `
enum Size {
    SMALL(1, 2),
    MIDDLE(count(3), 4),
    LARGE(5, 6);
    int a;
}` },
  { name: 'the types of a catch and the call behind', style: { RIGHT_MARGIN: 36, MULTI_CATCH_TYPES_WRAP: 1, CALL_PARAMETERS_WRAP: 1, ALIGN_TYPES_IN_MULTI_CATCH: false }, code: 'class Shop{void sell(){try{open();}catch(Closed|SoldOut|NoMoney e){close(e,tea,milk);}}}', to: `
class Shop {
    void sell() {
        try {
            open();
        } catch (Closed | SoldOut |
                NoMoney e) {
            close(e, tea, milk);
        }
    }
}` },
  { name: 'parameters of an annotation in an annotation', style: { RIGHT_MARGIN: 36, ANNOTATION_PARAMETER_WRAP: 5, ALIGN_MULTILINE_ANNOTATION_PARAMETERS: true }, code: 'class Shop{@Goods(first=@Good(name="tea",price=3),second=@Good(name="milk"))int count;}', to: `
class Shop {
    @Goods(first = @Good(name = "tea",
                         price = 3),
           second = @Good(name = "milk"))
    int count;
}` },
  { name: 'the message of an assert', style: { RIGHT_MARGIN: 36, ASSERT_STATEMENT_WRAP: 1, BINARY_OPERATION_WRAP: 1, CALL_PARAMETERS_WRAP: 1, ASSERT_STATEMENT_COLON_ON_NEXT_LINE: true }, code: 'class Shop{void sell(){assert count(tea,milk)==count(sugar):"there is no "+name(tea);}}', to: `
class Shop {
    void sell() {
        assert count(tea, milk) ==
                count(sugar) :
                "there is no " +
                        name(tea);
    }
}` },
  { name: 'the head of a for', style: { RIGHT_MARGIN: 36, FOR_STATEMENT_WRAP: 1, CALL_PARAMETERS_WRAP: 1, BINARY_OPERATION_WRAP: 1, FOR_STATEMENT_LPAREN_ON_NEXT_LINE: true, FOR_STATEMENT_RPAREN_ON_NEXT_LINE: true }, code: 'class Shop{void sell(){for(int first=count(tea),last=9;first<last&&isOpen(first);first+=2){}}}', to: `
class Shop {
    void sell() {
        for (
                int first = count(
                        tea), last = 9;
                first < last &&
                        isOpen(first);
                first += 2
        ) {
        }
    }
}` },
]);

layoutCases('calls behind each other, look after look', [
  { name: 'a chain that begins a line', style: { RIGHT_MARGIN: 43, CALL_PARAMETERS_WRAP: 1 }, code: `class Shop{Object list=
shop.goods
.first().sell(
add(tea,milk,sugar));}`, to: `
class Shop {
    Object list =
            shop.goods
                    .first().sell(
                            add(tea, milk, sugar));
}` },
  { name: 'the arguments of a call in the middle', style: { RIGHT_MARGIN: 36, METHOD_CALL_CHAIN_WRAP: 1, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{void sell(){shop.goods().filter(tea,milk).map(Good::name).sorted(byName,byPrice).toList();}}', to: `
class Shop {
    void sell() {
        shop.goods()
                .filter(tea, milk)
                .map(Good::name)
                .sorted(byName,
                        byPrice)
                .toList();
    }
}` },
  { name: 'lines within a call below the first call', style: { RIGHT_MARGIN: 36, ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class Shop{void sell(){shop.goods().filter(tea,
milk).map(
name)
.sorted(byName,
byPrice).toList();}}`, to: `
class Shop {
    void sell() {
        shop.goods().filter(tea,
                    milk).map(
                    name)
            .sorted(byName,
                    byPrice).toList();
    }
}` },
  { name: 'a chain as the value of an assignment', style: { RIGHT_MARGIN: 36, ASSIGNMENT_WRAP: 1, METHOD_CALL_CHAIN_WRAP: 5, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{void sell(){sum=shop.goods().prices().first(tea,milk).count();}}', to: `
class Shop {
    void sell() {
        sum = shop.goods()
                .prices()
                .first(tea, milk)
                .count();
    }
}` },
  { name: 'two chains in one operation', style: { RIGHT_MARGIN: 36, BINARY_OPERATION_WRAP: 1, METHOD_CALL_CHAIN_WRAP: 1, ALIGN_MULTILINE_CHAINED_METHODS: true }, code: 'class Shop{void sell(){int sum=tea.price().first().count()+milk.price().first().count();}}', to: `
class Shop {
    void sell() {
        int sum =
                tea.price().first()
                   .count() +
                        milk.price()
                            .first()
                            .count();
    }
}` },
  { name: 'a chain in the block of a lambda', style: { RIGHT_MARGIN: 36, METHOD_CALL_CHAIN_WRAP: 5, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{void sell(){goods.each(good->{shop.sell(good).pay(tea,milk).close();}).toList();}}', to: `
class Shop {
    void sell() {
        goods.each(good -> {
            shop.sell(good)
                    .pay(tea, milk)
                    .close();
        }).toList();
    }
}` },
]);

layoutCases('empty lists with line breaks, and breaks that are not kept', [
  { name: 'parameters', style: { RIGHT_MARGIN: 80, METHOD_PARAMETERS_LPAREN_ON_NEXT_LINE: true, KEEP_LINE_BREAKS: false }, code: `class Shop{void sell(
){open(
);}record Good(
){}}`, to: `
class Shop {
    void sell(
    ) {
        open();
    }

    record Good() {
    }
}` },
  { name: 'a record and an array', style: { RIGHT_MARGIN: 80, RPAREN_ON_NEW_LINE_IN_RECORD_HEADER: true, ARRAY_INITIALIZER_LBRACE_ON_NEXT_LINE: true, KEEP_LINE_BREAKS: false }, code: `class Shop{record Good(
){}int[]a={
};}`, to: `
class Shop {
    record Good(
    ) {
    }

    int[] a = {
    };
}` },
  { name: 'arguments that were broken', style: { RIGHT_MARGIN: 42, KEEP_LINE_BREAKS: false, CALL_PARAMETERS_WRAP: 1, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: `class Shop{void sell(){int sum=add(
price,
add(tea,
milk)
,sugar);}}`, to: `
class Shop {
    void sell() {
        int sum = add(
                price,
                add(tea, milk), sugar
        );
    }
}` },
  { name: 'the brace of an array behind the last comma', style: { RIGHT_MARGIN: 80, ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION: true }, code: `class Shop{int[]prices={1,2,
3,
};String[]names={"tea",
"milk",};}`, to: `
class Shop {
    int[] prices = {1, 2,
                    3,
                    };
    String[] names = {"tea",
                      "milk",};
}` },
  { name: 'both parentheses of a for look at the whole head', style: { RIGHT_MARGIN: 80, FOR_STATEMENT_LPAREN_ON_NEXT_LINE: true, FOR_STATEMENT_RPAREN_ON_NEXT_LINE: true }, code: `class Shop{void sell(){for(
int i=0;i<9;
i++){}for(int i=0;i<9;i++
){}}}`, to: `
class Shop {
    void sell() {
        for (
                int i = 0; i < 9;
                i++
        ) {
        }
        for (
                int i = 0; i < 9; i++
        ) {
        }
    }
}` },
]);

layoutCases('columns and long lines', [
  { name: 'the value on a line of its own', style: { RIGHT_MARGIN: 31, ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, ASSIGNMENT_WRAP: 1 }, isUnstable: true, code: 'class Shop{void sell(){int a=first(tea);String name=second(milk);long sum=third(sugar);}}', to: `
class Shop {
    void sell() {
        int    a    =
                first(tea);
        String name =
                second(milk);
        long   sum  =
                third(sugar);
    }
}` },
  { name: 'arguments of variables', style: { RIGHT_MARGIN: 35, ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, CALL_PARAMETERS_WRAP: 1 }, isUnstable: true, code: 'class Shop{void sell(){int a=add(tea,milk,sugar);String theName=add(tea,milk,sugar);long b=add(tea,milk);}}', to: `
class Shop {
    void sell() {
        int    a       = add(tea,
                milk, sugar);
        String theName = add(tea,
                milk, sugar);
        long   b       = add(tea,
                milk);
    }
}` },
  { name: 'arguments of variables below each other', style: { RIGHT_MARGIN: 35, ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, CALL_PARAMETERS_WRAP: 5, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, isUnstable: true, code: 'class Shop{void sell(){int a=add(tea,milk,sugar);String theName=add(tea,milk,sugar);long b=add(tea,milk);}}', to: `
class Shop {
    void sell() {
        int    a       = add(tea,
                             milk,
                             sugar);
        String theName = add(tea,
                             milk,
                             sugar);
        long   b       = add(tea,
                             milk);
    }
}` },
  { name: 'fields', style: { RIGHT_MARGIN: 37, ALIGN_GROUP_FIELD_DECLARATIONS: true, CALL_PARAMETERS_WRAP: 1 }, isUnstable: true, code: 'class Shop{int a=add(tea,milk,sugar);private String name=add(tea,milk);long theSum=add(tea);}', to: `
class Shop {
            int    a      = add(tea,
                    milk, sugar);
    private String name   = add(tea,
            milk);
            long   theSum = add(tea);
}` },
  { name: 'fields whose values go to the next line', style: { RIGHT_MARGIN: 29, ALIGN_GROUP_FIELD_DECLARATIONS: true, ASSIGNMENT_WRAP: 1 }, code: 'class Shop{List<Good> goods=shop.goods;Price x=tea.price;int count=milk.count;}', to: `
class Shop {
    List<Good> goods =
            shop.goods;
    Price      x     =
            tea.price;
    int        count =
            milk.count;
}` },
  { name: 'assignments', style: { RIGHT_MARGIN: 33, ALIGN_CONSECUTIVE_ASSIGNMENTS: true, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{void sell(){a=add(tea,milk,sugar);theName=add(tea,milk,sugar);prices[1]=add(tea,milk);}}', to: `
class Shop {
    void sell() {
        a         = add(tea,
                milk, sugar);
        theName   = add(tea,
                milk, sugar);
        prices[1] = add(tea,
                milk);
    }
}` },
  { name: 'simple methods', style: { RIGHT_MARGIN: 35, ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, CALL_PARAMETERS_WRAP: 1 }, isUnstable: true, code: 'class Shop{int a(){return add(tea,milk);}String theName(){return name(tea,milk);}long b(){return 1;}}', to: `
class Shop {
    int a() {
                return add(tea,
                        milk);
            }

    String theName() {
                return name(tea,
                        milk);
            }

    long b() {return 1;}
}` },
  { name: 'a long line is judged without the blanks of its column', style: { RIGHT_MARGIN: 33, CALL_PARAMETERS_WRAP: 1, ALIGN_GROUP_FIELD_DECLARATIONS: true, ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true }, isUnstable: true, code: 'class Shop{void sell(){int a=first(one,two);String second=third(four,five);}}', to: `
class Shop {
    void sell() {
        int    a      = first(
                one, two);
        String second = third(
                four, five);
    }
}` },
  { name: 'fields judged so', style: { RIGHT_MARGIN: 33, CALL_PARAMETERS_WRAP: 1, ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: 'class Shop{int a=first(one,two);List<String> second=third(four,five);}', to: `
class Shop {
    int          a      = first(
            one, two);
    List<String> second = third(
            four, five);
}` },
  { name: 'two variables in one field', style: { RIGHT_MARGIN: 47, ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: 'class Shop{int a,b;String name=one;List<String>goods=two;}', to: `
class Shop {
    int          a, b;
    String       name  = one;
    List<String> goods = two;
}` },
  { name: 'fields with comments', style: { RIGHT_MARGIN: 36, ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{/*x*/private int a=1;private List<String>goods=two;//last
public long c=3;}`, to: `
class Shop {/*x*/
    private int          a     = 1;
    private List<String> goods = two;//last
    public long c = 3;
}` },
  { name: 'a loop with assignments in columns', style: { RIGHT_MARGIN: 36, FOR_STATEMENT_WRAP: 1, ALIGN_CONSECUTIVE_ASSIGNMENTS: true, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{void sell(){for(int first=one.two(three),second=four;isOpen;first++){}}}', to: `
class Shop {
    void sell() {
        for (int first = one.two(
                three), second = four;
             isOpen; first++) {
        }
    }
}` },
]);

layoutCases('what belongs to a column', [
  { name: 'names with an index end the column', style: { RIGHT_MARGIN: 80, ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: 'class Shop{void sell(){a[1]=tea;prices[22]=milk;sum=5;}}', to: `
class Shop {
    void sell() {
        a[1]       = tea;
        prices[22] = milk;
                     sum = 5;
    }
}` },
  { name: 'an assignment without braces goes on by itself', style: { RIGHT_MARGIN: 80, ALIGN_CONSECUTIVE_ASSIGNMENTS: true, ASSIGNMENT_WRAP: 2 }, code: 'class Shop{void sell(){if(isOpen)sum=price=tea;for(;;)sum=count(tea);}}', to: `
class Shop {
    void sell() {
        if (isOpen)
            sum =
                    price =
                            tea;
        for (; ; )
             sum =
                     count(tea);
    }
}` },
  { name: 'variables of a case', style: { RIGHT_MARGIN: 80, ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true }, code: 'class Shop{void sell(){switch(tea){case 1:int a=1;String name="b";break;}int c=2;String other="d";}}', to: `
class Shop {
    void sell() {
        switch (tea) {
            case 1:
                int a = 1;
                String name = "b";
                break;
        }
        int    c     = 2;
        String other = "d";
    }
}` },
  { name: 'several fields in one statement', style: { RIGHT_MARGIN: 80, ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: 'class Shop{boolean a,b;int count;private long d=1,e=2;String name="f";}', to: `
class Shop {
            boolean a, b;
            int     count;
    private long    d    = 1, e = 2;
            String  name = "f";
}` },
  { name: 'a comment glued to the type changes nothing', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{
int a=1;
/*sugar*/int count=3;
}`, to: `
class Shop {
              int a     = 1;
    /*sugar*/ int count = 3;
}` },
  { name: 'a comment with a blank behind it does', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{
int a=1;
/*sugar*/ int count=3;
}`, to: `
class Shop {
    int a = 1;
    /*sugar*/ int count = 3;
}` },
  { name: 'an assignment within an assignment', style: { RIGHT_MARGIN: 80, ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: 'class Shop{void sell(){a=theSum=tea;price=milk;b+=sugar;}}', to: `
class Shop {
    void sell() {
        a     = theSum = tea;
        price = milk;
        b += sugar;
    }
}` },
  { name: 'a class between variables', style: { RIGHT_MARGIN: 80, ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, KEEP_SIMPLE_CLASSES_IN_ONE_LINE: true }, isUnstable: true, code: 'class Shop{void sell(){int a=1;class Good{int b;}String name="c";long d=2;record Price(int e){}String other="f";}}', to: `
class Shop {
    void sell() {
        int    a     = 1;
        class Good {
            int b;
        }
        String name  = "c";
        long   d     = 2;
        record Price(int e) {}
        String other = "f";
    }
}` },
  { name: 'a file without a class', style: { RIGHT_MARGIN: 80, ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `int a=1;
String name="b";
void main(){}`, to: `
int a = 1;
String name = "b";

void main() {
}` },
  { name: 'several fields on several lines', style: { RIGHT_MARGIN: 80, ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{
int a,
b;
String name;
long count;
}`, to: `
class Shop {
    int a,
            b;
    String name;
    long   count;
}` },
  { name: 'fields with comments', style: { RIGHT_MARGIN: 80, ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{
int a=1;/*tea*/
String name="b";
//milk
long c=2;
/*sugar*/int count=3;
}`, to: `
class Shop {
              int    a     = 1;/*tea*/
              String name  = "b";
    //milk
              long   c     = 2;
    /*sugar*/ int    count = 3;
}` },
  { name: 'an assignment in a call with assignments in columns', style: { ASSIGNMENT_WRAP: 2, ALIGN_CONSECUTIVE_ASSIGNMENTS: true, ALIGN_MULTILINE_ASSIGNMENT: true }, code: 'class Shop{void sell(){open(tea=milk=count);}}', to: `
class Shop {
    void sell() {
        open(
                tea =
                        milk =
                                count);
    }
}` },
  { name: 'an assignment in a call without them', style: { ASSIGNMENT_WRAP: 2, ALIGN_MULTILINE_ASSIGNMENT: true }, code: 'class Shop{void sell(){open(tea=milk=count);}}', to: `
class Shop {
    void sell() {
        open(
                tea =
                milk =
                        count);
    }
}` },
  { name: 'the semicolon of a chain that a loop holds, with assignments in columns', style: { METHOD_CALL_CHAIN_WRAP: 2, WRAP_SEMICOLON_AFTER_CALL_CHAIN: true, ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: 'class Shop{void sell(){while(isOpen)shop.goods().first().sell();}}', to: `
class Shop {
    void sell() {
        while (isOpen) shop.goods()
                .first()
                .sell()
        ;
    }
}` },
  { name: 'the semicolon of a chain that a loop holds', style: { METHOD_CALL_CHAIN_WRAP: 2, WRAP_SEMICOLON_AFTER_CALL_CHAIN: true }, code: 'class Shop{void sell(){while(isOpen)shop.goods().first().sell();}}', to: `
class Shop {
    void sell() {
        while (isOpen) shop.goods()
                .first()
                .sell()
                ;
    }
}` },
  { name: 'a line break inside a comment before fields on one line', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{/**
*goods
*/abstract Goods goods()throws Closed;private final Goods tea=first;private int count=2;}`, to: `
class Shop {
    /**
     * goods
     */
    abstract Goods goods() throws Closed;

    private final Goods tea   = first;
    private       int   count = 2;
}` },
  { name: 'a line break behind the comment before another member', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{
//sizes
enum Size{}final Goods tea=first;final int count=2;}`, to: `
class Shop {
    //sizes
    enum Size {}

    final Goods tea   = first;
    final int   count = 2;
}` },
  { name: 'a line break inside a text block before a field', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{private final String tea="""
green""";final int count=2;}`, to: `
class Shop {
    private final String tea   = """
            green""";
    final         int    count = 2;
}` },
  { name: 'a line break inside the member before', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{void sell(){
}private final Goods tea=first;final int count=2;}`, to: `
class Shop {
    void sell() {
    }

    private final Goods tea = first;
    final int count = 2;
}` },
  { name: 'a field behind a method with lines', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{Shop(){
}final int sum=1;final String name=tea;int b=2;}`, to: `
class Shop {
    Shop() {
    }

    final int sum = 1;
    final String name = tea;
          int    b    = 2;
}` },
  { name: 'a field behind a parameter on a line of its own', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{void sell(int a,
final int b){}final int sum=1;final String name=tea;}`, to: `
class Shop {
    void sell(int a,
              final int b) {
    }

    final int    sum  = 1;
    final String name = tea;
}` },
  { name: 'a document before a field behind a break', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{Shop(){
}final int sum=1;/**x*/ final String name=tea;final long b=2;}`, to: `
class Shop {
    Shop() {
    }

    final int sum = 1;
    /**
     * x
     */
    final String name = tea;
    final long b = 2;
}` },
  { name: 'two documents with a method between them', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{/**a*/int sum=1;void sell(){
}/**b*/String name=tea;}`, to: `
class Shop {
    /**
     * a
     */
    int sum = 1;

    void sell() {
    }

    /**
     * b
     */
    String name = tea;
}` },
]);

layoutCases('comments as elements of a list', [
  { name: 'parameters of an annotation', style: { RIGHT_MARGIN: 42, ANNOTATION_PARAMETER_WRAP: 5, ALIGN_MULTILINE_ANNOTATION_PARAMETERS: true }, code: `class Shop{@Named(name="till",/*open*/value={one,two},//closed
last=3)int sum;}`, to: `
class Shop {
    @Named(name = "till",
/*open*/
           value = {one, two},
//closed
           last = 3)
    int sum;
}` },
  { name: 'the parenthesis behind a comment in an annotation', style: { RIGHT_MARGIN: 47, ANNOTATION_PARAMETER_WRAP: 1, ALIGN_MULTILINE_ANNOTATION_PARAMETERS: true }, code: `class Shop{@Named(name="till",value=3//closed
)int sum;}`, to: `
class Shop {
    @Named(name = "till", value = 3//closed
           )
    int sum;
}` },
  { name: 'operands with the sign on the next line', style: { RIGHT_MARGIN: 25, BINARY_OPERATION_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true, ALIGN_MULTILINE_BINARY_OPERATION: true }, code: `class Shop{int sum=first//one
+second//two
+third+fourth;}`, to: `
class Shop {
    int sum = first//one
              + second
//two
              + third
              + fourth;
}` },
  { name: 'a condition with the sign on the next line', style: { RIGHT_MARGIN: 25, TERNARY_OPERATION_WRAP: 5, TERNARY_OPERATION_SIGNS_ON_NEXT_LINE: true, ALIGN_MULTILINE_TERNARY_OPERATION: true }, code: `class Shop{int sum=isOpen//one
?second//two
:third+fourth;}`, to: `
class Shop {
    int sum = isOpen
//one
              ? second
//two
              : third + fourth;
}` },
  { name: 'a check', style: { RIGHT_MARGIN: 36, ASSERT_STATEMENT_WRAP: 1, ASSERT_STATEMENT_COLON_ON_NEXT_LINE: true }, code: `class Shop{void sell(){assert isOpen//one
:"closed today";}}`, to: `
class Shop {
    void sell() {
        assert isOpen//one
                : "closed today";
    }
}` },
  { name: 'calls', style: { RIGHT_MARGIN: 36, METHOD_CALL_CHAIN_WRAP: 5, ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class Shop{void sell(){shop.goods()//one
.first()/*two*/.second().third(four);}}`, to: `
class Shop {
    void sell() {
        shop.goods()//one
            .first()/*two*/.second()
            .third(four);
    }
}` },
  { name: 'the first call', style: { RIGHT_MARGIN: 36, METHOD_CALL_CHAIN_WRAP: 5, WRAP_FIRST_METHOD_IN_CALL_CHAIN: true }, code: 'class Shop{void sell(){shop/*one*/.goods().first().second(four);}}', to: `
class Shop {
    void sell() {
        shop/*one*/
                .goods()
                .first()
                .second(four);
    }
}` },
  { name: 'a comment that a list begins with', style: { RIGHT_MARGIN: 36, CALL_PARAMETERS_WRAP: 1 }, code: `class Shop{void sell(){order(/*one*/first(a,
b),second,third);}}`, to: `
class Shop {
    void sell() {
        order(/*one*/first(a,
                b), second, third);
    }
}` },
]);

layoutCases('annotations of record components', [
  { name: 'on lines of their own', style: { RIGHT_MARGIN: 80, RECORD_COMPONENTS_WRAP: 2, ANNOTATION_NEW_LINE_IN_RECORD_COMPONENT: true }, code: 'record Order(@Id int first,@Named("a")@Small final String second,int third){}', to: `
record Order(@Id
             int first,
             @Named("a")
             @Small
             final String second,
             int third) {
}` },
  { name: 'before a comment', style: { RIGHT_MARGIN: 80, RECORD_COMPONENTS_WRAP: 2, ANNOTATION_NEW_LINE_IN_RECORD_COMPONENT: true }, code: `record Order(@Id/*key*/int first,@Named("a")//name
String second){}`, to: `
record Order(@Id/*key*/int first,
             @Named("a")
//name
             String second) {
}` },
  { name: 'beside them when the components are chopped', style: { RIGHT_MARGIN: 40, RECORD_COMPONENTS_WRAP: 5, ANNOTATION_NEW_LINE_IN_RECORD_COMPONENT: true }, code: 'record Order(@Id int first,@Named("a")@Small final String second,int third){}', to: `
record Order(@Id int first,
             @Named("a") @Small final String second,
             int third) {
}` },
]);

layoutCases('text blocks', [
  { name: 'aligned', style: { RIGHT_MARGIN: 80, ALIGN_MULTILINE_TEXT_BLOCKS: true }, code: `class Shop{String a="""
one
  two
""";void sell(){order(first,"""
three
""");}}`, to: `
class Shop {
    String a = """
               one
                 two
               """;

    void sell() {
        order(first, """
                     three
                     """);
    }
}` },
  { name: 'with the usual settings', style: { RIGHT_MARGIN: 80 }, code: `class Shop{String a="""
one
  two
""";void sell(){order(first,"""
three
""");}}`, to: `
class Shop {
    String a = """
            one
              two
            """;

    void sell() {
        order(first, """
                three
                """);
    }
}` },
]);

layoutCases('indents that count from what stands before', [
  { name: 'a question', style: { RIGHT_MARGIN: 80, USE_RELATIVE_INDENTS: true, TERNARY_OPERATION_SIGNS_ON_NEXT_LINE: true }, code: `class Shop{void sell(){int sum=add(isOpen
?tea+
milk
:sugar+
bread);}}`, to: `
class Shop {
    void sell() {
        int sum = add(isOpen
                              ? tea +
                                        milk
                              : sugar +
                                        bread);
    }
}` },
  { name: 'arguments', style: { RIGHT_MARGIN: 80, USE_RELATIVE_INDENTS: true }, code: `class Shop{void sell(){int sum=add(tea,count(
milk,
sugar));}}`, to: `
class Shop {
    void sell() {
        int sum = add(tea, count(
                milk,
                sugar));
    }
}` },
]);

layoutCases('chains in other places', [
  { name: 'in a condition', style: { RIGHT_MARGIN: 36, METHOD_CALL_CHAIN_WRAP: 1, CALL_PARAMETERS_WRAP: 1, ALIGN_MULTILINE_CHAINED_METHODS: true, TERNARY_OPERATION_WRAP: 1 }, code: 'class Shop{int sum=isOpen?shop.goods().first().second(a,b):shop.other().third(c,d);}', to: `
class Shop {
    int sum = isOpen ?
            shop.goods().first()
                .second(a, b) :
            shop.other()
                .third(c, d);
}` },
  { name: 'a call whose arguments are broken in a chain', style: { RIGHT_MARGIN: 36, METHOD_CALL_CHAIN_WRAP: 1, CALL_PARAMETERS_WRAP: 1, ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class Shop{void sell(){shop.goods(first,
second).other(third,fourth).last(fifth,sixth);}}`, to: `
class Shop {
    void sell() {
        shop.goods(first,
                    second)
            .other(third, fourth)
            .last(fifth, sixth);
    }
}` },
  { name: 'in an array', style: { RIGHT_MARGIN: 36, ARRAY_INITIALIZER_WRAP: 1, CALL_PARAMETERS_WRAP: 1 }, code: `class Shop{int[]all={shop(one,
two)};}`, to: `
class Shop {
    int[] all = {shop(one,
            two)};
}` },
  { name: 'relative indents and a colon', style: { RIGHT_MARGIN: 36, USE_RELATIVE_INDENTS: true, TERNARY_OPERATION_WRAP: 5, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{int sum=isOpen?first(one,two,three):second(four,five,six);}', to: `
class Shop {
    int sum = isOpen ?
                      first(one,
                              two,
                              three) :
                      second(four,
                              five,
                              six);
}` },
  { name: 'one argument in a list that is chopped', style: { RIGHT_MARGIN: 36, CALL_PARAMETERS_WRAP: 5 }, code: 'class Shop{void sell(){order(first(second(third,fourth)));}}', to: `
class Shop {
    void sell() {
        order(first(second(third,
                fourth)));
    }
}` },
  { name: 'one argument on a line of its own', style: { RIGHT_MARGIN: 36, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: 'class Shop{void sell(){order(first+second(third,fourth));}}', to: `
class Shop {
    void sell() {
        order(first + second(
                third,
                fourth
        ));
    }
}` },
]);

layoutCases('the calls of a builder', [
  { name: 'stand below each other anew behind the call of a builder', style: { BUILDER_METHODS: 'name', ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class Shop{void sell(){order.goods()
.first()
.name(tea)
.second().third()
.last();}}`, to: `
class Shop {
    void sell() {
        order.goods()
             .first()
                .name(tea)
                .second().third()
                .last();
    }
}` },
  { name: 'all calls of a builder', style: { BUILDER_METHODS: 'name,price,build', ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class Shop{void sell(){order.name(tea)
.price(3)
.build();}}`, to: `
class Shop {
    void sell() {
        order.name(tea)
                .price(3)
                .build();
    }
}` },
  { name: 'indents are kept from the builder furthest left on', style: { BUILDER_METHODS: 'name, price', KEEP_BUILDER_METHODS_INDENTS: true }, code: `class Shop{void sell(){order.goods()
  .first()
    .name(tea)
      .second()
        .price(3)
    .last();}}`, to: `
class Shop {
    void sell() {
        order.goods()
                .first()
                .name(tea)
                  .second()
                    .price(3)
                .last();
    }
}` },
  { name: 'indents behind a builder that begins no line', style: { BUILDER_METHODS: 'name', KEEP_BUILDER_METHODS_INDENTS: true }, code: `class Shop{void sell(){order.name(tea)
  .first()
    .second();}}`, to: `
class Shop {
    void sell() {
        order.name(tea)
                .first()
                .second();
    }
}` },
  { name: 'a call of a builder begins a line when the others need not', style: { BUILDER_METHODS: 'name' }, code: 'class Shop{void sell(){order.goods().name(tea).price(3);}}', to: `
class Shop {
    void sell() {
        order.goods()
                .name(tea).price(3);
    }
}` },
  { name: "the semicolon doesn't count them", style: { BUILDER_METHODS: 'name', WRAP_SEMICOLON_AFTER_CALL_CHAIN: true }, code: `class Shop{void sell(){order.goods()
.name(tea)
.last();}}`, to: `
class Shop {
    void sell() {
        order.goods()
                .name(tea)
                .last();
    }
}` },
]);

layoutCases('columns of a chosen part', [
  { name: 'only what the part touches has a column', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop {
    void sell() {
        a = 1;
        «sum = 2;
        name = 3»;
        location = 4;
    }
}
`, to: `
class Shop {
    void sell() {
        a = 1;
        sum  = 2;
        name = 3;
        location = 4;
    }
}
` },
  { name: 'what stands outside pulls the others to itself', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop {
    void sell() {
        «a = 1;
        s»um = 2;
        location = 4;
    }
}
`, to: `
class Shop {
    void sell() {
        a   = 1;
        sum = 2;
        location = 4;
    }
}
` },
  { name: 'the end of a statement belongs to it', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop {
    void sell() {
        a = 1;
        sum = 2;«
        name = 3;
   » }
}
`, to: `
class Shop {
    void sell() {
        a = 1;
        sum = 2;
        name = 3;
    }
}
` },
  { name: 'one line alone loses its column', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop {
    void sell() {
        a    = 1;
        name = 3;
        «b    = 2;»
    }
}
`, to: `
class Shop {
    void sell() {
        a    = 1;
        name = 3;
        b = 2;
    }
}
` },
  { name: 'variables', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true }, code: `class Shop {
    void sell() {
        int a = 1;
        «String name = tea;
        lo»ng sum = 2;
        double all = 3;
    }
}
`, to: `
class Shop {
    void sell() {
        int a = 1;
        String name = tea;
        long sum = 2;
        double all = 3;
    }
}
` },
  { name: 'fields', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop {
    int a = 1;
    «String name = tea;
    lo»ng sum = 2;
    double all = 3;
}
`, to: `
class Shop {
    int a = 1;
    String name = tea;
    long sum = 2;
    double all = 3;
}
` },
  { name: 'simple methods', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true }, code: `class Shop {
    int a() {return 1;}
    «String name() {return tea;}
    long s»um() {return 2;}
    double all() {return 3;}
}
`, to: `
class Shop {
    int a() {return 1;}

    String name() {return tea;}

    long sum() {return 2;}
    double all() {return 3;}
}
` },
  { name: 'a comment outside changes nothing', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop {
    void open() {
        // key
    }

    «void sell() {
        a = 1;
        name = 2;
    }»

    int sum;
}
`, to: `
class Shop {
    void open() {
        // key
    }

    void sell() {
        a    = 1;
        name = 2;
    }

    int sum;
}
` },
  { name: 'modifiers stand below those that stay', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop {
  private int a = «1;
  pri»vate static Tea b = 2;
}
`, to: `
class Shop {
  private int a = 1;
  private static Tea b = 2;
}
` },
]);

layoutCases('the blanks before a part that stays', [
  { name: 'throws', code: `class Shop {
     void sell(int a)«
   »           throws Closed {
     }
}
`, to: `
class Shop {
     void sell(int a)
     throws Closed {
     }
}
` },
  { name: 'implements', code: `class Shop
  «  »    implements Open {
}
`, to: `
class Shop
implements Open {
}
` },
  { name: 'the first name of a list', code: `class Shop implements
  «  »    Open {
}
`, to: `
class Shop implements
Open {
}
` },
  { name: 'an argument', code: `class Shop {
    int a = add(
«   »   tea);
}
`, to: `
class Shop {
    int a = add(
            tea);
}
` },
]);

layoutCases('conditions with the sign on the next line', [
  { name: 'the outer sign goes first', style: { RIGHT_MARGIN: 45, BINARY_OPERATION_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{boolean isOpen(){return door==null||(state&OPEN)!=0;}}', to: `
class Shop {
    boolean isOpen() {
        return door == null
                || (state & OPEN) != 0;
    }
}` },
  { name: 'also when what is in parentheses is too long', style: { RIGHT_MARGIN: 41, BINARY_OPERATION_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{boolean isOpen(){return door==null||(state&OPEN)!=0;}}', to: `
class Shop {
    boolean isOpen() {
        return door == null
                || (state & OPEN) != 0;
    }
}` },
  { name: 'both signs', style: { RIGHT_MARGIN: 36, BINARY_OPERATION_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{boolean isOpen(){return door==null||(state&OPEN)!=0;}}', to: `
class Shop {
    boolean isOpen() {
        return door == null
                || (state & OPEN)
                != 0;
    }
}` },
  { name: 'parentheses on a line of their own', style: { RIGHT_MARGIN: 31, BINARY_OPERATION_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{boolean isOpen(){return door==null||(state&OPEN)!=0;}}', to: `
class Shop {
    boolean isOpen() {
        return door == null ||
                (state & OPEN)
                        != 0;
    }
}` },
  { name: 'parentheses behind an inner sign are apart', style: { RIGHT_MARGIN: 42, BINARY_OPERATION_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{boolean isOpen(){return door==null||0!=(state&OPEN);}}', to: `
class Shop {
    boolean isOpen() {
        return door == null || 0 != (state
                & OPEN);
    }
}` },
  { name: 'chopped down', style: { RIGHT_MARGIN: 41, BINARY_OPERATION_WRAP: 5, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{boolean isOpen(){return door==null||(state&OPEN)!=0;}}', to: `
class Shop {
    boolean isOpen() {
        return door == null
                || (state & OPEN) != 0;
    }
}` },
  { name: 'and a call in it', style: { RIGHT_MARGIN: 46, BINARY_OPERATION_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true, CALL_PARAMETERS_WRAP: 1 }, code: 'class Shop{boolean isOpen(){return door==null||(state(day)&OPEN)!=0&&!isFull;}}', to: `
class Shop {
    boolean isOpen() {
        return door == null
                || (state(day) & OPEN) != 0
                && !isFull;
    }
}` },
  { name: 'a product of sums', style: { RIGHT_MARGIN: 42, BINARY_OPERATION_WRAP: 1, BINARY_OPERATION_SIGN_ON_NEXT_LINE: true }, code: 'class Shop{int sum(){return (first+second)*third-(fourth+fifth)/sixth;}}', to: `
class Shop {
    int sum() {
        return (first + second) * third
                - (fourth + fifth)
                / sixth;
    }
}` },
]);

layoutCases('an argument that is too long by itself', [
  { name: 'the others stay as they are', style: { RIGHT_MARGIN: 58, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, isUnstable: true, code: `class Shop{void open(){log.info("The shop is open, and the first customer is there",
first,second);}}`, to: `
class Shop {
    void open() {
        log.info(
                "The shop is open, and the first customer is there",
                first, second
        );
    }
}` },
  { name: 'unless it is longer than a line', style: { RIGHT_MARGIN: 50, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: `class Shop{void open(){log.info("The shop is open, and the first customer is there",
first,second);}}`, to: `
class Shop {
    void open() {
        log.info(
                "The shop is open, and the first customer is there",
                first,
                second
        );
    }
}` },
  { name: 'another list is broken before', style: { RIGHT_MARGIN: 58, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, isUnstable: true, code: `class Shop{void open(){order(first,second,third,fourth,fifth,sixth,seventh,eighth,ninth,tenth);log.info("The shop is open, and the first customer is there",
first,second);}}`, to: `
class Shop {
    void open() {
        order(
                first,
                second,
                third,
                fourth,
                fifth,
                sixth,
                seventh,
                eighth,
                ninth,
                tenth
        );
        log.info(
                "The shop is open, and the first customer is there",
                first, second
        );
    }
}` },
  { name: 'a line of the text is measured where it stood', style: { RIGHT_MARGIN: 66, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: `class Shop{void open(){log.info(
                       "The shop is open, and the first customer is there",
first,second);}}`, to: `
class Shop {
    void open() {
        log.info(
                "The shop is open, and the first customer is there",
                first,
                second
        );
    }
}` },
  { name: 'the same further left', style: { RIGHT_MARGIN: 66, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, isUnstable: true, code: `class Shop{void open(){log.info(
     "The shop is open, and the first customer is there",
first,second);}}`, to: `
class Shop {
    void open() {
        log.info(
                "The shop is open, and the first customer is there",
                first, second
        );
    }
}` },
]);

layoutCases('calls behind each other with several lists', [
  { name: 'the first list stays on its line', style: { RIGHT_MARGIN: 48, CALL_PARAMETERS_WRAP: 1, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true }, code: 'class Shop{Order one(){return findFirst(customer,address).addTo(basket,other);}}', to: `
class Shop {
    Order one() {
        return findFirst(
                customer, address).addTo(
                basket, other);
    }
}` },
  { name: 'three lists', style: { RIGHT_MARGIN: 46, CALL_PARAMETERS_WRAP: 1, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true }, code: 'class Shop{void one(){orders.findFirst(customer,address).addTo(basket,other).send(first,second);}}', to: `
class Shop {
    void one() {
        orders.findFirst(
                customer, address).addTo(
                basket, other).send(
                first, second);
    }
}` },
  { name: 'four lists', style: { RIGHT_MARGIN: 45, CALL_PARAMETERS_WRAP: 1, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true }, code: 'class Shop{void one(){int x=a.one(two,three).four(five,six).seven(eight,nine).ten(eleven,twelve);}}', to: `
class Shop {
    void one() {
        int x = a.one(two, three).four(
                five, six).seven(
                eight, nine).ten(
                eleven, twelve);
    }
}` },
]);

layoutCases('a comment behind the annotations', [
  { name: 'of a parameter', style: { RIGHT_MARGIN: 80, PARAMETER_ANNOTATION_WRAP: 2 }, code: `class Shop{void sell(@Named("tea") //key
String name,int count){}}`, to: `
class Shop {
    void sell(
            @Named("tea")
            //key
            String name, int count) {
    }
}` },
  { name: 'of a constant', style: { RIGHT_MARGIN: 80, ENUM_FIELD_ANNOTATION_WRAP: 2 }, code: `enum Kind{@Named("tea") //key
TEA,MILK}`, to: `
enum Kind {
    @Named("tea")
    //key
    TEA, MILK
}` },
  { name: 'behind a keyword it stays', style: { RIGHT_MARGIN: 80, PARAMETER_ANNOTATION_WRAP: 2 }, code: `class Shop{void sell(@Named final @Small //key
String name){}}`, to: `
class Shop {
    void sell(
            @Named
            final @Small //key
            String name) {
    }
}` },
]);

layoutCases('lists inside the arguments of new objects, the parenthesis broken at the end', [
  { name: 'all of them', style: { RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 1, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, isUnstable: true, code: 'class Shop{void sell(){orders.add(new Order(customer,new Address("Main Street",12,"Seoul"),List.of(first,second,third)));}}', to: `
class Shop {
    void sell() {
        orders.add(new Order(
                customer,
                             new Address(
                                     "Main Street",
                                     12,
                                     "Seoul"),
                             List.of(
                                     first,
                                     second,
                                     third)));
    }
}` },
  { name: 'the last one', style: { RIGHT_MARGIN: 52, CALL_PARAMETERS_WRAP: 1, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, isUnstable: true, code: 'class Shop{void sell(){orders.add(new Order(customer,new Address("Main Street",12,"Seoul"),List.of(first,second,third)));}}', to: `
class Shop {
    void sell() {
        orders.add(new Order(
                customer, new Address(
                "Main Street", 12, "Seoul"),
                             List.of(
                                     first, second,
                                     third)));
    }
}` },
  { name: 'one inside', style: { RIGHT_MARGIN: 54, CALL_PARAMETERS_WRAP: 1, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, isUnstable: true, code: 'class Shop{void sell(){orders.add(new Order(customer,new Address("Main Street",12,"Seoul"),List.of(first,second,third)));}}', to: `
class Shop {
    void sell() {
        orders.add(new Order(
                customer, new Address(
                "Main Street",
                                      12, "Seoul"),
                List.of(first, second, third)));
    }
}` },
  { name: 'the outer one', style: { RIGHT_MARGIN: 70, CALL_PARAMETERS_WRAP: 1, CALL_PARAMETERS_LPAREN_ON_NEXT_LINE: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, isUnstable: true, code: 'class Shop{void sell(){orders.add(new Order(customer,new Address("Main Street",12,"Seoul"),List.of(first,second,third)));}}', to: `
class Shop {
    void sell() {
        orders.add(new Order(
                customer,
                             new Address("Main Street", 12, "Seoul"),
                             List.of(first, second, third)));
    }
}` },
]);

layoutCases('statements on one line whose assignment is always broken', [
  { name: 'the inner one comes first', style: { RIGHT_MARGIN: 42, ASSIGNMENT_WRAP: 2 }, code: 'class Shop{void sell(){while(open)if(order.isPaid())last=order;}}', to: `
class Shop {
    void sell() {
        while (open)
            if (order.isPaid())
                last =
                        order;
    }
}` },
]);

layoutCases('a comment inside a chain or an operation', [
  { name: 'between the dot and the name', code: `class Shop{int sell(){return shop.
// the ones of today
orders.sum(
first);}}`, to: `
class Shop {
    int sell() {
        return shop.
// the ones of today
        orders.sum(
                        first);
    }
}` },
  { name: 'before the dot', code: `class Shop{int sell(){return order
/*all*/.sum(
first);}}`, to: `
class Shop {
    int sell() {
        return order
/*all*/.sum(
                        first);
    }
}` },
  { name: 'with a body in the arguments', code: `class Shop{int sell(){return shop.
// by name
sorted(row->{
name(
row);
}).first(
1);}}`, to: `
class Shop {
    int sell() {
        return shop.
// by name
        sorted(row -> {
    name(
            row);
}).first(
                        1);
    }
}` },
  { name: 'at the end of the arguments, and one behind the dot', code: `class Shop{void sell(){shop.sell(
// nothing yet
).
// later
close();}}`, to: `
class Shop {
    void sell() {
        shop.sell(
// nothing yet
                ).
// later
        close();
    }
}` },
  { name: 'at the end of a body, and one behind the dot', code: `class Shop{void sell(){shop.sell(row->{
// nothing yet
}).
// later
close();}}`, to: `
class Shop {
    void sell() {
        shop.sell(row -> {
// nothing yet
                }).
// later
        close();
    }
}` },
  { name: 'before the operand of the second part of a condition', style: { ALIGN_MULTILINE_BINARY_OPERATION: true }, code: `class Shop{void sell(){price=cheap?low:full-
/* per piece */part;}}`, to: `
class Shop {
    void sell() {
        price = cheap ? low : full -
                              /* per piece */part;
    }
}` },
  { name: 'before the operand of the first part of a condition', style: { ALIGN_MULTILINE_BINARY_OPERATION: true }, code: `class Shop{int sell(){return cheap?full-
/* per piece */part:low;}}`, to: `
class Shop {
    int sell() {
        return cheap ? full -
                       /* per piece */part : low;
    }
}` },
  { name: 'before the sign in a condition inside another one', style: { ALIGN_MULTILINE_BINARY_OPERATION: true }, code: `class Shop{int sell(){return open?old?count
/* of all */-left:none:0;}}`, to: `
class Shop {
    int sell() {
        return open ? old ? count
                            /* of all */ - left : none : 0;
    }
}` },
  { name: 'before the colon of a condition', style: { TERNARY_OPERATION_SIGNS_ON_NEXT_LINE: true }, code: 'class Shop{String size=big?large/** L */:small;}', to: `
class Shop {
    String size = big ? large/** L */ : small;
}` },
  { name: 'no blank before the colon that begins the last part', style: { TERNARY_OPERATION_SIGNS_ON_NEXT_LINE: true, SPACE_BEFORE_COLON: false }, code: 'class Shop{String size=big?large:small;}', to: `
class Shop {
    String size = big ? large: small;
}` },
]);

layoutCases('a comment between keywords, or behind an annotation', [
  { name: 'else and if', style: { RIGHT_MARGIN: 40 }, code: 'class Shop{void sell(){if(open)sell();else /*again*/ if(orders.isEmpty())close();}}', to: `
class Shop {
    void sell() {
        if (open) sell();
        else /*again*/ if (orders.isEmpty())
            close();
    }
}` },
  { name: 'else and if, the condition broken', style: { RIGHT_MARGIN: 50, BINARY_OPERATION_WRAP: 1 }, code: 'class Shop{void sell(){if(open)sell();else /*again*/ if(orders.isEmpty()&&closing)close();}}', to: `
class Shop {
    void sell() {
        if (open) sell();
        else /*again*/ if (orders.isEmpty() &&
                closing) close();
    }
}` },
  { name: 'do and while', style: { RIGHT_MARGIN: 50 }, code: `class Shop{void sell(){do{sell();}
/* until the evening */ while(clock.isBefore(closing.minus(rest)));}}`, to: `
class Shop {
    void sell() {
        do {
            sell();
        }
        /* until the evening */
        while (clock.isBefore(closing.minus(rest)));
    }
}` },
  { name: 'a constant', code: 'class Shop{enum Kind{@Old /** green */ TEA,@Old/** cold */ MILK}}', to: `
class Shop {
    enum Kind {@Old /** green */TEA, @Old/** cold */MILK}
}` },
  { name: 'a constant whose arguments are broken', code: `class Shop{enum Kind{@Old /** green */ TEA(1,
2)}}`, to: `
class Shop {
    enum Kind {
        @Old /** green */TEA(1,
                2)
    }
}` },
]);

layoutCases('assignments that push each other', [
  { name: 'after an operator of several signs', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop{void sell(){total>>>=shift;
parts[bucket]=rest;}}`, to: `
class Shop {
    void sell() {
                        total >>>= shift;
        parts[bucket] = rest;
    }
}` },
  { name: 'names of one length before an element of an array', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop{void sell(){i=first;
lo=1;
hi=1;
a[0]=rest;}}`, to: `
class Shop {
    void sell() {
        i    = first;
        lo   = 1;
        hi   = 1;
        a[0] = rest;
    }
}` },
  { name: 'an element of an array first', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop{void sell(){row[0]=first;
at=1;
row[at]=second;}}`, to: `
class Shop {
    void sell() {
        row[0] =  first;
                  at = 1;
        row[at] = second;
    }
}` },
  { name: 'an element of an array with an operator first', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop{void sell(){row[at]+=i;
x=1;
row[at-1]=rest;
total=1;}}`, to: `
class Shop {
    void sell() {
        row[at] += i;
        x           = 1;
        row[at - 1] = rest;
        total       = 1;
    }
}` },
  { name: 'an operator first, and more of them behind it', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop{void sell(){i-=step;
yy=1;
index=1;
row[index]=rest;}}`, to: `
class Shop {
    void sell() {
        i -= step;
        yy         = 1;
        index = 1;
        row[index] = rest;
    }
}` },
]);

layoutCases('columns and tabs', [
  { name: 'fields that had other lines', style: { USE_TAB_CHARACTER: true, ALIGN_GROUP_FIELD_DECLARATIONS: true, KEEP_LINE_BREAKS: false }, code: `class Shop{Long12345678 id;Name
name;}`, to: `
class Shop {
	Long12345678 id;
	Name         name;
}` },
  { name: 'assignments, a tab of one column', style: { USE_TAB_CHARACTER: true, ALIGN_CONSECUTIVE_ASSIGNMENTS: true, TAB_SIZE: 1, KEEP_LINE_BREAKS: false }, code: `class Shop{void sell(){numberOfOrders=1;all
=2;}}`, to: `
class Shop {
				void sell() {
								numberOfOrders = 1;
								all            = 2;
				}
}` },
  { name: 'the parenthesis below the first parameter', style: { USE_TAB_CHARACTER: true, ALIGN_MULTILINE_METHOD_BRACKETS: true, METHOD_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, isUnstable: true, code: `class Shop{@Old int sell(
int count){}}`, to: `
class Shop {
	@Old
	int sell(
			int count
	        ) {
	}
}` },
]);

layoutCases('a chosen part inside broken lists', [
  { name: 'a parameter, the ones before it further right', code: `class Shop {
    void sell(int count,
                            int price,
        int«
rest) { }»
}
`, to: `
class Shop {
    void sell(int count,
                            int price,
        int
                      rest) {
    }
}
` },
  { name: 'a parameter, the ones before it further left', code: `class Shop {
    void sell(int count,
        int price,
        int«
rest) { }»
}
`, to: `
class Shop {
    void sell(int count,
        int price,
        int
                      rest) {
    }
}
` },
  { name: 'a chain in the arguments', style: { ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class Shop {
    int sell() {
        sell(first,
second,
shop.count()«
.sum());»
    }
}
`, to: `
class Shop {
    int sell() {
        sell(first,
second,
shop.count()
                     .sum());
    }
}
` },
  { name: 'a chain in an array', style: { ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION: true }, code: `class Shop {
    int sell() {
        int[] all = {first,
second,
shop.count()«
.sum()};»
    }
}
`, to: `
class Shop {
    int sell() {
        int[] all = {first,
second,
shop.count()
                             .sum()};
    }
}
` },
  { name: 'a condition in an array', style: { ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION: true }, code: `class Shop {
    int sell() {
        int[] all = {first,
second,
open ?«
some : none};»
    }
}
`, to: `
class Shop {
    int sell() {
        int[] all = {first,
second,
open ?
                             some : none};
    }
}
` },
  { name: 'the later ones of a column', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop {
static int all;«
final int rest;
private int sum;»
}
`, to: `
class Shop {
static int all;
final  int rest;
private int sum;
}
` },
  { name: 'the empty body of a method behind blanks, with tabs', style: { USE_TAB_CHARACTER: true }, code: `class Shop {
            _void sell() {«}»
}
`, to: `
class Shop {
            _void sell() {
            }
}
` },
  { name: 'a statement in a method behind blanks, with tabs', style: { USE_TAB_CHARACTER: true }, code: `class Shop {
            _void sell() {«count();»
}
}
`, to: `
class Shop {
            _void sell() {
	            count();
}
}
` },
  { name: 'a part of a JavaDoc comment', code: `class Shop {
/**
     * The shop.

     * It «sells
     * tea»s.

     * And milk.
     */void sell() { }
}
`, to: `
class Shop {
/**
     * The shop.

     * It sells
 * teas.

     * And milk.
     */void sell() { }
}
` },
  { name: 'a part of a JavaDoc comment in a line of its own', code: `class Shop {
    /**
     * The shop.

     * It «sells
     * tea»s.

     * And milk.
     */
    void sell() { }
}
`, to: `
class Shop {
    /**
     * The shop.

     * It sells
     * teas.

     * And milk.
     */
    void sell() { }
}
` },
  { name: 'from inside a JavaDoc comment to the end, with tabs', style: { USE_TAB_CHARACTER: true }, code: `class Shop {
    /**
     * The shop.
     * It «sells.
     */ void sell() { } »
}
`, to: `
class Shop {
    /**
     * The shop.
     * It sells.
	 */
    void sell() {
    }
}
` },
]);

layoutCases('an assignment inside a list, with consecutive assignments in columns', [
  { name: 'an argument', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class Shop{void sell(){order(first,last=
next);}}`, to: `
class Shop {
    void sell() {
        order(first, last =
              next);
    }
}` },
  { name: 'an argument that is a call goes further in', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class Shop{void sell(){order(first,last=
next());}}`, to: `
class Shop {
    void sell() {
        order(first, last =
                next());
    }
}` },
  { name: 'an element of an array', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION: true }, code: `class Shop{void sell(){int[]all={first,
last=
next};}}`, to: `
class Shop {
    void sell() {
        int[] all = {first,
                     last =
                     next};
    }
}` },
  { name: 'in parentheses', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, ALIGN_MULTILINE_PARENTHESIZED_EXPRESSION: true }, code: `class Shop{void sell(){if((last=
next)!=null)order(last);}}`, to: `
class Shop {
    void sell() {
        if ((last =
             next) != null) order(last);
    }
}` },
  { name: 'in parentheses, the sign in the next line', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, ALIGN_MULTILINE_PARENTHESIZED_EXPRESSION: true }, code: `class Shop{void sell(){while((line
=reader.read())!=null)order(line);}}`, to: `
class Shop {
    void sell() {
        while ((line
                = reader.read()) != null) order(line);
    }
}` },
  { name: 'one inside another', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, ALIGN_MULTILINE_PARENTHESIZED_EXPRESSION: true }, code: `class Shop{void sell(){order((first=
last=
next));}}`, to: `
class Shop {
    void sell() {
        order((first =
               last =
               next));
    }
}` },
]);

layoutCases('comments that begin a line inside a field', [
  { name: 'behind the modifiers in the same line', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{private long number;
private // of all
int count;
private short left;}`, to: `
class Shop {
    private long number;
    private // of all
    int count;
    private short left;
}` },
  { name: 'such fields below each other', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{private // of all
int count;
private // of one
byte part;
private short left;}`, to: `
class Shop {
    private // of all
    int count;
    private // of one
    byte part;
    private short left;
}` },
  { name: 'on a line of its own the comment makes no difference', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{private
/* of all */
int count;
private
byte part;}`, to: `
class Shop {
    private
    /* of all */
            int count;
    private
    byte part;
}` },
  { name: 'before the name', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{private long number;
private int
/* of all */ count;
private short left;}`, to: `
class Shop {
    private long number;
    private int
            /* of all */ count;
    private short left;
}` },
  { name: 'two before the name', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{private long number;
private int
/* of */ /* all */ count;}`, to: `
class Shop {
    private long number;
    private int
            /* of */ /* all */ count;
}` },
]);

layoutCases('longer groups of assignments that push each other', [
  { name: 'many names, and an element of an array with a name', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop{void sell(){name=first;
at=0;
i=at;
count=offset;
total=null;
index=total;
name=total;
total=null;
count=size;
index=0;
to=name;
index=offset;
index=0;
table[i]=length;
name=null;
count=table[i];}}`, to: `
class Shop {
    void sell() {
        name     = first;
        at       = 0;
        i        = at;
        count    = offset;
        total    = null;
        index    = total;
        name     = total;
        total    = null;
        count    = size;
        index    = 0;
        to       = name;
        index    = offset;
        index    = 0;
        table[i] = length;
        name     = null;
        count    = table[i];
    }
}` },
  { name: 'elements behind an operator', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true }, code: `class Shop{void sell(){total+=price;
sum=next();
last=null;
count=size;
table[at+1]=last;
sum=0;}}`, to: `
class Shop {
    void sell() {
        total += price;
        sum           = next();
        last = null;
        count = size;
        table[at + 1] = last;
        sum           = 0;
    }
}` },
]);

layoutCases('smart tabs: the tabs of what a list or a column moved', [
  { name: 'a parameter behind a comment in the first column has blanks only', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{void sell(int count,
// c
int price){}}`, to: `
class Shop {
	void sell(int count,
// c
              int price) {
	}
}` },
  { name: 'so has one behind several', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{void sell(int count,
// c
// d
int price){}}`, to: `
class Shop {
	void sell(int count,
// c
// d
              int price) {
	}
}` },
  { name: 'when the first one begins a line, they keep the tabs of that', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{void sell(
int count,
// c
int price){}}`, to: `
class Shop {
	void sell(
			int count,
// c
			int price) {
	}
}` },
  { name: 'a parameter behind a comment that has a line of its own', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{void sell(int count,
/* c */
int price){}}`, to: `
class Shop {
	void sell(int count,
			/* c */
			  int price) {
	}
}` },
  { name: 'an operand behind such a comment', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_MULTILINE_BINARY_OPERATION: true }, code: `class Shop{void sell(){price=count+
/* c */
first;}}`, to: `
class Shop {
	void sell() {
		price = count +
				/* c */
				first;
	}
}` },
  { name: 'an operator behind it', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_MULTILINE_BINARY_OPERATION: true }, code: `class Shop{void sell(){price=count
/* c */
+first;}}`, to: `
class Shop {
	void sell() {
		price = count
				/* c */
		        + first;
	}
}` },
  { name: 'a call of a chain behind it', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class Shop{void sell(){price=shop.first()
// c
.count();}}`, to: `
class Shop {
	void sell() {
		price = shop.first()
// c
                    .count();
	}
}` },
  { name: 'a third argument behind a comment', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class Shop{void sell(){order(first,
second,
// c
third);}}`, to: `
class Shop {
	void sell() {
		order(first,
		      second,
// c
              third);
	}
}` },
  { name: 'a sign that another one pushed', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{final int count
=3;
final long price=1;}`, to: `
class Shop {
	final int count
			= 3;
	final long price = 1;
}` },
  { name: 'a sign below one inside a line', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{final long price=1;
final int count
=3;}`, to: `
class Shop {
	final long price = 1;
	final int count
			= 3;
}` },
  { name: 'a comment before the sign counts for nothing', style: { USE_TAB_CHARACTER: true, SMART_TABS: true, ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{final long price=1;
final int count
    // c
=3;}`, to: `
class Shop {
	final long price = 1;
	final int count
			// c
			= 3;
}` },
]);

layoutCases('part of a text: the lines of a JavaDoc comment have the tabs of its first line', [
  { name: 'it begins a line', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{
  /** The shop. */
  class Shelf{«/**
 * A shelf
 */Shelf(){}»}}`, to: `
class Shop{
  /** The shop. */
  class Shelf{
	  /**
	   * A shelf
	   */
	  Shelf() {
	  }}}` },
  { name: 'it stands behind a brace', style: { USE_TAB_CHARACTER: true, SMART_TABS: true }, code: `class Shop{enum Size{/**«
 * Small.
 */»}}`, to: `
class Shop{enum Size{/**
 * Small.
 */}}` },
]);

layoutCases('a method whose head has a comment: what is behind it counts from the line that the comment ends', [
  { name: 'the name in the next line, the body chosen', code: `class Shop{
  int/* c */
      count(){«return 1;}}»`, to: `
class Shop{
  int/* c */
      count(){
          return 1;
      }
}` },
  { name: 'nothing before the name', code: `class Shop{
  int/* c */
count(){«return 1;}}»`, to: `
class Shop{
  int/* c */
count(){
    return 1;
}
}` },
  { name: 'the parentheses in the next line', code: `class Shop{
  int count/* c */
      (){«return 1;}}»`, to: `
class Shop{
  int count/* c */
      (){
          return 1;
      }
}` },
  { name: 'throws in the next line', code: `class Shop{
  int count()/* c */
      throws Lost{«return 1;}}»`, to: `
class Shop{
  int count()/* c */
      throws Lost{
          return 1;
      }
}` },
  { name: 'the closing brace alone', code: `class Shop{int/* c */
   count(){«}}»`, to: `
class Shop{int/* c */
   count(){
   }
}` },
  { name: 'without a comment it counts from the first line', code: `class Shop{
  int
      count(){«return 1;}}»`, to: `
class Shop{
  int
      count(){
      return 1;
  }
}` },
  { name: 'with braces of their own depth', style: { METHOD_BRACE_STYLE: 3 }, code: 'class Shop{int count()/* c */throws Lost{return 1;}}', to: `
class Shop {
    int count()/* c */throws Lost
        {
        return 1;
        }
}` },
  { name: 'a comment before the parentheses', code: 'class Shop{int count/* c */ (int price)throws Lost{return 1;}}', to: `
class Shop {
    int count/* c */(int price) throws Lost {
        return 1;
    }
}` },
]);

layoutCases('consecutive assignments in columns with the sign on the next line', [
  { name: 'a name that begins a line stands below the first one', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 20 }, isUnstable: true, code: 'class Shop{void sell(){first=second=third;}}', to: `
class Shop {
    void sell() {
        first  =
        second
               = third;
    }
}` },
  { name: 'so it does when all are broken', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 5, RIGHT_MARGIN: 20 }, code: 'class Shop{void sell(){first=second=third;}}', to: `
class Shop {
    void sell() {
        first =
        second
              = third;
    }
}` },
  { name: 'behind a sign that begins a line it is further in', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 20 }, code: `class Shop{void sell(){first
=second=third;}}`, to: `
class Shop {
    void sell() {
        first
                =
                second
                = third;
    }
}` },
  { name: 'the name of a field before it', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 24 }, code: 'class Shop{void sell(){this.first=second=third;}}', to: `
class Shop {
    void sell() {
        this.first =
        second
                   = third;
    }
}` },
  { name: 'a sign that is broken stands below the one that it pushed', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 5, RIGHT_MARGIN: 26 }, isUnstable: true, code: `class Shop{void sell(){shop=tea;
shop.count=milkAndTea;}}`, to: `
class Shop {
    void sell() {
        shop       = tea;
        shop.count
                   = milkAndTea;
    }
}` },
  { name: 'the same with an element of an array', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 5, RIGHT_MARGIN: 24 }, isUnstable: true, code: `class Shop{void sell(){shop=tea;
price[1]=111111111;}}`, to: `
class Shop {
    void sell() {
        shop     = tea;
        price[1]
                 = 111111111;
    }
}` },
  { name: 'a longer name in the next line: the second name leaves the column', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 21 }, isUnstable: true, code: `class Shop{void sell(){first=second=third;
secondOne=1;}}`, to: `
class Shop {
    void sell() {
        first     =
                second
                  = third;
        secondOne
                  = 1;
    }
}` },
  { name: 'a name as long as the second one does not do that', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 21 }, isUnstable: true, code: `class Shop{void sell(){first=second=third;
second=1;}}`, to: `
class Shop {
    void sell() {
        first  =
        second
               = third;
        second = 1;
    }
}` },
  { name: 'nor does a longer one before it', style: { ALIGN_CONSECUTIVE_ASSIGNMENTS: true, PLACE_ASSIGNMENT_SIGN_ON_NEXT_LINE: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 21 }, code: `class Shop{void sell(){secondOne=1;
first=second=third;}}`, to: `
class Shop {
    void sell() {
        secondOne
                = 1;
        first   =
                second
                = third;
    }
}` },
]);

layoutCases('several variables in one declaration, in columns', [
  { name: 'all names and all signs of local variables', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, RIGHT_MARGIN: 40, ASSIGNMENT_WRAP: 5 }, isUnstable: true, code: 'class Shop{void sell(){int tea=1,milk=2,sugarAndBread=3,egg=4;}}', to: `
class Shop {
    void sell() {
        int
                           tea           =
                1,
                           milk          =
                                   2,
                           sugarAndBread =
                                   3,
                           egg           =
                                   4;
    }
}` },
  { name: 'one behind an operation that was broken', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, RIGHT_MARGIN: 40, BINARY_OPERATION_WRAP: 5 }, isUnstable: true, code: 'class Shop{void sell(){int price=first+second+third+tea,sum=1;}}', to: `
class Shop {
    void sell() {
        int          price = first +
                second +
                third +
                tea, sum   = 1;
    }
}` },
  { name: 'without a value', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, RIGHT_MARGIN: 40, BINARY_OPERATION_WRAP: 1 }, isUnstable: true, code: 'class Shop{void sell(){int price=first+second+third+tea,sum;}}', to: `
class Shop {
    void sell() {
        int                  price =
                first + second + third +
                        tea, sum;
    }
}` },
  { name: 'a declaration behind it', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, RIGHT_MARGIN: 30, ASSIGNMENT_WRAP: 5 }, isUnstable: true, code: `class Shop{void sell(){int tea,milk=3,sugar,egg=4;
long sum=3;}}`, to: `
class Shop {
    void sell() {
        int  tea, milk  = 3,
             sugar, egg = 4;
        long sum        = 3;
    }
}` },
  { name: 'one behind an operation, in a field', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, RIGHT_MARGIN: 40, BINARY_OPERATION_WRAP: 5 }, code: 'class Shop{int price=first+second+third+tea,sum=1;}', to: `
class Shop {
    int price        = first +
            second +
            third +
            tea, sum = 1;
}` },
  { name: 'a call that was broken ends the column', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 5 }, isUnstable: true, code: 'class Shop{int price=count(first,second,third),sum=1;}', to: `
class Shop {
    int price = count(first,
            second,
            third), sum = 1;
}` },
  { name: 'so it does when all its arguments get lines', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, RIGHT_MARGIN: 80, CALL_PARAMETERS_WRAP: 2 }, isUnstable: true, code: 'class Shop{int price=count(first,second,third),sum=1;}', to: `
class Shop {
    int price = count(first,
            second,
            third), sum = 1;
}` },
  { name: 'so does a chain', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, RIGHT_MARGIN: 40, METHOD_CALL_CHAIN_WRAP: 5 }, isUnstable: true, code: 'class Shop{int price=shop.first().second().third(),sum=1;}', to: `
class Shop {
    int price = shop.first()
            .second()
            .third(), sum = 1;
}` },
  { name: 'a call that had its lines before does not', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 5 }, code: `class Shop{int price=count(first,
second,
third),sum=1;}`, to: `
class Shop {
    int price           = count(first,
            second,
            third), sum = 1;
}` },
  { name: 'nor does a constructor', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 5 }, code: 'class Shop{Tea price=new Tea(first,second,third),sum=1;}', to: `
class Shop {
    Tea price           = new Tea(first,
            second,
            third), sum = 1;
}` },
  { name: 'nor does the operation inside a call', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 5, BINARY_OPERATION_WRAP: 5 }, code: 'class Shop{int price=count(first+second+thirdOne),sum=1;}', to: `
class Shop {
    int price              = count(first +
            second +
            thirdOne), sum = 1;
}` },
  { name: 'a call among local variables', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, RIGHT_MARGIN: 40, CALL_PARAMETERS_WRAP: 5 }, code: 'class Shop{void sell(){int price=count(first,second,third),sum=1;}}', to: `
class Shop {
    void sell() {
        int price = count(
                first,
                second,
                third), sum = 1;
    }
}` },
]);

layoutCases('a call behind the sign, with several variables in one declaration', [
  { name: 'the call begins a line of its own', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, RIGHT_MARGIN: 34, ASSIGNMENT_WRAP: 5, CALL_PARAMETERS_WRAP: 5, CALL_PARAMETERS_RPAREN_ON_NEXT_LINE: true }, code: 'class Shop{long tea=count(first,second,third),milk=a;}', to: `
class Shop {
    long
            tea     =
            count(first,
                    second,
                    third
            ), milk = a;
}` },
  { name: 'a line of its own before', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, CALL_PARAMETERS_WRAP: 2 }, code: `class Shop{long tea =
count(first,second,third),milk=a;}`, to: `
class Shop {
    long tea                     =
            count(first,
                    second,
                    third), milk = a;
}` },
  { name: 'the sign on a line of its own before', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, CALL_PARAMETERS_WRAP: 2 }, code: `class Shop{long tea
=count(first,second,third),milk=a;}`, to: `
class Shop {
    long tea
                         = count(first,
            second,
            third), milk = a;
}` },
  { name: 'on one line before', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, CALL_PARAMETERS_WRAP: 2 }, isUnstable: true, code: 'class Shop{long tea=count(first,second,third),milk=a;}', to: `
class Shop {
    long tea = count(first,
            second,
            third), milk = a;
}` },
]);

layoutCases('resources that always get lines, behind another statement', [
  { name: 'the ( on the next line, a list behind it that has room', style: { RIGHT_MARGIN: 50, RESOURCE_LIST_WRAP: 2, RESOURCE_LIST_LPAREN_ON_NEXT_LINE: true, MULTI_CATCH_TYPES_WRAP: 5 }, code: 'class Shop{void sell(){while(()->tea)try(var shop=new Shop();final Reader book=milk){open();}catch(Closed|java.io.IOException e){close();}}}', to: `
class Shop {
    void sell() {
        while (() -> tea) try (
                var shop = new Shop();
                final Reader book = milk) {
            open();
        } catch (Closed | java.io.IOException e) {
            close();
        }
    }
}` },
  { name: 'the first resource behind the (', style: { RIGHT_MARGIN: 50, RESOURCE_LIST_WRAP: 2, MULTI_CATCH_TYPES_WRAP: 5 }, code: 'class Shop{void sell(){while(()->tea)try(var shop=new Shop();final Reader book=milk){open();}catch(Closed|java.io.IOException e){close();}}}', to: `
class Shop {
    void sell() {
        while (() -> tea)
            try (var shop = new Shop();
                 final Reader book = milk) {
                open();
            } catch (Closed |
                     java.io.IOException e) {
                close();
            }
    }
}` },
]);

layoutCases('blanks inside the parentheses of an annotation, with their lines', [
  { name: 'no blank behind the ( when it asks for a line', style: { SPACE_WITHIN_ANNOTATION_PARENTHESES: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true }, code: 'class Shop{@Name("tea") int tea;}', to: `
class Shop {
    @Name("tea" )
    int tea;
}` },
  { name: 'none before the ) either', style: { SPACE_WITHIN_ANNOTATION_PARENTHESES: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true, RPAREN_ON_NEW_LINE_IN_ANNOTATION: true }, code: 'class Shop{@Name(first="tea",second=1) int tea;}', to: `
class Shop {
    @Name(first = "tea", second = 1)
    int tea;
}` },
  { name: 'only the ) asks for a line', style: { SPACE_WITHIN_ANNOTATION_PARENTHESES: true, RPAREN_ON_NEW_LINE_IN_ANNOTATION: true }, code: 'class Shop{@Name("tea") int tea;}', to: `
class Shop {
    @Name( "tea")
    int tea;
}` },
  { name: 'a list with a line', style: { SPACE_WITHIN_ANNOTATION_PARENTHESES: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true }, code: `class Shop{@Name("tea",
second=1) int tea;}`, to: `
class Shop {
    @Name(
            "tea",
            second = 1 )
    int tea;
}` },
  { name: 'a comment before the )', style: { SPACE_WITHIN_ANNOTATION_PARENTHESES: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true, RPAREN_ON_NEW_LINE_IN_ANNOTATION: true }, code: 'class Shop{@Name("tea"/* leaf */) int tea;}', to: `
class Shop {
    @Name("tea"/* leaf */ )
    int tea;
}` },
  { name: 'nothing in it', style: { SPACE_WITHIN_ANNOTATION_PARENTHESES: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true, RPAREN_ON_NEW_LINE_IN_ANNOTATION: true }, code: 'class Shop{@Name() int tea;}', to: `
class Shop {
    @Name()
    int tea;
}` },
]);

layoutCases('the blank before an array in an annotation, with the line behind the (', [
  { name: 'an array has its blank and no line', style: { SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true }, code: `class Shop{@Name({"tea",
"milk"}) int tea;}`, to: `
class Shop {
    @Name( {"tea",
            "milk"})
    int tea;
}` },
  { name: 'with a line behind the { too', style: { SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true }, code: `class Shop{@Name({
"tea","milk"}) int tea;}`, to: `
class Shop {
    @Name( {
            "tea", "milk"})
    int tea;
}` },
  { name: 'a line of the text stays', style: { SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true }, code: `class Shop{@Name(
{"tea","milk"}) int tea;}`, to: `
class Shop {
    @Name(
            {"tea", "milk"})
    int tea;
}` },
  { name: 'other values get the blank', style: { SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true }, code: 'class Shop{@Name(first=1) int tea;}', to: `
class Shop {
    @Name( first = 1)
    int tea;
}` },
  { name: 'and lose it with a line', style: { SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE: true, NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true }, code: `class Shop{@Name(first=1,
second={"tea"}) int tea;}`, to: `
class Shop {
    @Name(
            first = 1,
            second = {"tea"})
    int tea;
}` },
  { name: 'without the line only arrays have it', style: { SPACE_BEFORE_ANNOTATION_ARRAY_INITIALIZER_LBRACE: true }, code: 'class Shop{@Name(first={"tea"}) int tea;}', to: `
class Shop {
    @Name(first = {"tea"})
    int tea;
}` },
  { name: 'an array without the blank gets the line', style: { NEW_LINE_AFTER_LPAREN_IN_ANNOTATION: true }, code: `class Shop{@Name({"tea",
"milk"}) int tea;}`, to: `
class Shop {
    @Name(
            {"tea",
                    "milk"})
    int tea;
}` },
]);

layoutCases('fields with blank lines between them that are not kept', [
  { name: 'one column', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 0 }, code: `class Shop{
Shop shop;
int tea=1;

long sugar=2;


char egg=3;
}`, to: `
class Shop {
    Shop shop;
    int  tea   = 1;
    long sugar = 2;
    char egg   = 3;
}` },
  { name: 'one line is kept', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 1 }, code: `class Shop{
Shop shop;
int tea=1;

long sugar=2;


char egg=3;
}`, to: `
class Shop {
    Shop shop;
    int  tea = 1;

    long sugar = 2;

    char egg = 3;
}` },
  { name: 'a comment between them', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 0 }, isUnstable: true, code: `class Shop{
Shop shop;
int tea=1;

// sweet

long sugar=2;
}`, to: `
class Shop {
    Shop shop;
    int  tea   = 1;

// sweet
    long sugar = 2;
}` },
  { name: 'other modifiers begin a new column', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 0 }, code: `class Shop{
Shop shop;
int tea=1;

final long sugar=2;
}`, to: `
class Shop {
    Shop shop;
    int  tea = 1;
    final long sugar = 2;
}` },
  { name: 'so does a method', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 0 }, code: `class Shop{
Shop shop;
int tea=1;

void sell(){}

long sugar=2;
}`, to: `
class Shop {
    Shop shop;
    int  tea = 1;

    void sell() {
    }

    long sugar = 2;
}` },
  { name: 'with a blank line that is asked for', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 0, BLANK_LINES_AROUND_FIELD: 1 }, code: `class Shop{
Shop shop;
int tea=1;

long sugar=2;
}`, to: `
class Shop {
    Shop shop;

    int  tea   = 1;

    long sugar = 2;
}` },
  { name: 'no line kept at all', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, KEEP_BLANK_LINES_IN_DECLARATIONS: 0, KEEP_LINE_BREAKS: false }, code: `class Shop{
Shop shop;
int tea=1;

long sugar=2;
}`, to: `
class Shop {
    Shop shop;
    int  tea   = 1;
    long sugar = 2;
}` },
  { name: 'local variables have two columns all the same', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, KEEP_BLANK_LINES_IN_CODE: 0 }, isUnstable: true, code: `class Shop{void sell(){
open();
int tea=1;

long sugar=2;}}`, to: `
class Shop {
    void sell() {
        open();
        int tea = 1;
        long sugar = 2;
    }
}` },
]);

layoutCases('a comment that went to the next line and comes back keeps no blank', [
  { name: 'behind a field whose value got a line', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 44 }, code: `class Shop{
static Tea t=22; // the first one is
static final int NUMBER_OF_LEAVES=3;
static Sugar s;}`, to: `
class Shop {
    static       Tea   t                =
            22;// the first one is
    static final int   NUMBER_OF_LEAVES = 3;
    static       Sugar s;
}` },
  { name: 'the value and the name have lines', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 38 }, code: `class Shop{
static Tea t=22; // the first one is
static final int NUMBER_OF_LEAVES=3;
static Sugar s;}`, to: `
class Shop {
    static       Tea   t                =
            22;// the first one is
    static final int
                       NUMBER_OF_LEAVES =
            3;
    static       Sugar s;
}` },
  { name: 'with room for it all the time', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true, ASSIGNMENT_WRAP: 1, RIGHT_MARGIN: 70 }, code: `class Shop{
static Tea t=22; // the first one is
static final int NUMBER_OF_LEAVES=3;
static Sugar s;}`, to: `
class Shop {
    static       Tea   t                = 22; // the first one is
    static final int   NUMBER_OF_LEAVES = 3;
    static       Sugar s;
}` },
  { name: 'behind an annotation, when the braces need a second look', style: { RIGHT_MARGIN: 56 }, code: `class Shop{@Open @Names("unchecked and so") // Leaves of the first day
final Tea sell(){Tea tea;synchronized(tea){/**/if(open){sell();}else{close((tea()));}}return tea;}}`, to: `
class Shop {
    @Open
    @Names("unchecked and so")// Leaves of the first day
    final Tea sell() {
        Tea tea;
        synchronized (tea) {/**/
            if (open) {
                sell();
            } else {
                close((tea()));
            }
        }
        return tea;
    }
}` },
]);

layoutCases('methods in columns whose body gets lines, with columns inside it', [
  { name: 'the { on the next line', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 2 }, isUnstable: true, code: `class Shop{T sell(){T t;Tea s;open();}
}`, to: `
class Shop {
    T sell()
    {
        T t;
        Tea s;
        open();
    }
}` },
  { name: 'the { on the next line, further in', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 4 }, isUnstable: true, code: `class Shop{T sell(){T t;Tea s;open();}
}`, to: `
class Shop {
    T sell()
        {
            T t;
            Tea s;
            open();
        }
}` },
  { name: 'the { on the next line, as deep as the body', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 3 }, isUnstable: true, code: `class Shop{T sell(){T t;Tea s;open();}
}`, to: `
class Shop {
    T sell()
        {
        T t;
        Tea s;
        open();
        }
}` },
  { name: 'the { had its line', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 2 }, isUnstable: true, code: `class Shop{T sell()
{T t;Tea s;open();}
}`, to: `
class Shop {
    T sell()
    {T      t;
        Tea s;
        open();
    }
}` },
  { name: 'the { at the end of the line', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true }, isUnstable: true, code: `class Shop{T sell(){T t;Tea s;open();}
}`, to: `
class Shop {
    T sell() {T      t;
                 Tea s;
                 open();
             }
}` },
  { name: 'without columns of methods', style: { ALIGN_CONSECUTIVE_VARIABLE_DECLARATIONS: true, ALIGN_SUBSEQUENT_SIMPLE_METHODS: false, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 2 }, code: `class Shop{T sell(){T t;Tea s;open();}
}`, to: `
class Shop {
    T sell()
    {
        T   t;
        Tea s;
        open();
    }
}` },
]);

layoutCases('methods in columns, the body of a longer one gets lines', [
  { name: 'the body stays in the column that the { has left', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 4 }, isUnstable: true, code: `class Shop{Shop shop;
m tea(){s();}
long sugar(){s();}
m egg(){e();m();}
}`, to: `
class Shop {
    Shop shop;

    m tea() {s();}

    long sugar() {s();}

    m egg()
        {
                e();
                m();
            }
}` },
  { name: 'as deep as the braces', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 3 }, isUnstable: true, code: `class Shop{Shop shop;
m tea(){s();}
long sugar(){s();}
m egg(){if(e){e();}m();}
m milk(){}
}`, to: `
class Shop {
    Shop shop;

    m tea() {s();}

    long sugar() {s();}

    m egg()
        {
            if (e) {
                e();
            }
            m();
            }

    m milk() {}
}` },
  { name: 'the { below the method', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 2 }, isUnstable: true, code: `class Shop{Shop shop;
m tea(){s();}
long sugar(){s();}
m egg(){e();m();}
}`, to: `
class Shop {
    Shop shop;

    m tea() {s();}

    long sugar() {s();}

    m egg()
    {
                e();
                m();
            }
}` },
  { name: 'several of them', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 4 }, isUnstable: true, code: `class Shop{Shop shop;
m tea(){s();}
long sugar(){e();m();}
long cinnamonAndSugar(){s();}
m egg(){e();m();}
m milk(){s();}
}`, to: `
class Shop {
    Shop shop;

    m tea() {s();}

    long sugar()
        {
                e();
                m();
            }

    long cinnamonAndSugar() {s();}

    m egg()
        {
                e();
                m();
            }

    m milk() {s();}
}` },
  { name: 'the shorter one behind it', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true, METHOD_BRACE_STYLE: 4 }, isUnstable: true, code: `class Shop{Shop shop;
long sugar(){s();}
m egg(){e();m();}
}`, to: `
class Shop {
    Shop shop;

    long sugar() {s();}

    m egg()
                 {
                     e();
                     m();
                 }
}` },
  { name: 'the { at the end of the line, each one longer', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true }, isUnstable: true, code: `class Shop{Shop shop;
m tea(){s();}
m sugarAndMilk(){return 1;}
String cinnamonAndTea(){e();m();}
}`, to: `
class Shop {
    Shop shop;

    m tea()                 {s();}

    m sugarAndMilk() {return 1;}

    String cinnamonAndTea() {
                                e();
                                m();
                            }
}` },
  { name: 'three with lines', style: { ALIGN_SUBSEQUENT_SIMPLE_METHODS: true, KEEP_SIMPLE_METHODS_IN_ONE_LINE: true }, isUnstable: true, code: `class Shop{Shop shop;
m sugar(){s();}
long egg(){e();m();}
String cinnamon(){e();m();}
}`, to: `
class Shop {
    Shop shop;

    m sugar()         {s();}

    long egg() {
                          e();
                          m();
                      }

    String cinnamon() {
                          e();
                          m();
                      }
}` },
]);

layoutCases('fields whose modifiers stand behind something in their line', [
  { name: 'a comment before the second one', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: `class Shop{Shop shop;
public Tea tea=null;
/* sweet */public int sugar=1;}`, to: `
class Shop {
    Shop shop;
               public Tea tea   = null;
    /* sweet */public int sugar = 1;
}` },
  { name: 'a comment before both', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, isUnstable: true, code: `class Shop{Shop shop;
/* hot */public Tea tea=null;
/* very sweet */public int sugar=1;}`, to: `
class Shop {
    Shop shop;
    /* hot */       public Tea tea   = null;
    /* very sweet */public int sugar = 1;
}` },
  { name: 'the first one is chosen, the JavaDoc of the second one is not', style: { ALIGN_GROUP_FIELD_DECLARATIONS: true }, code: 'class Shop{/*«*/public Tea tea=null; »/** sweet */public int sugar=1;}', to: `
class Shop{/**/
                public Tea tea  = null;
    /** sweet */public int sugar=1;}` },
]);

layoutCases('an operand is chosen in the head of a for whose ( has a line', [
  { name: 'it counts from its line', code: `class Shop{void sell(){
for
(i=0;
tea&&«
sugar»;
i++){}}}`, to: `
class Shop{void sell(){
for
(i=0;
tea&&
        sugar;
i++){}}}` },
  { name: 'the ( behind the for', code: `class Shop{void sell(){
for (i=0;
tea&&«
sugar»;
i++){}}}`, to: `
class Shop{void sell(){
for (i=0;
tea&&
        sugar;
i++){}}}` },
]);
