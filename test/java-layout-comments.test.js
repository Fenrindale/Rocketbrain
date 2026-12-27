'use strict';

// JavaDoc and other comments in the Java layout (runtime/java-layout: JavaDocs, Comments), and the places that may change (Layout). What is expected was seen in IntelliJ IDEA 2026.3;
// the code is Rocketbrain's own.

const { layoutCases } = require('./helpers/java-layout-cases');

layoutCases('JavaDoc', [
  { name: 'the tags get an order and stand below each other', code: `class Shop {
/**
* Sells goods.
* @throws Closed when it is closed
* @return how many are left
* @param count how many
* @since 3
* @param name of whom
* @author Solo
* @throws Failure else
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * Sells goods.
     *
     * @param count how many
     * @param name  of whom
     * @return how many are left
     * @throws Closed  when it is closed
     * @throws Failure else
     * @author Solo
     * @since 3
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'nothing is changed when it is switched off', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
/**
* Sells goods.
* @throws Closed when it is closed
* @return how many are left
* @param count how many
* @since 3
* @param name of whom
* @author Solo
* @throws Failure else
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * Sells goods.
     * @throws Closed when it is closed
     * @return how many are left
     * @param count how many
     * @since 3
     * @param name of whom
     * @author Solo
     * @throws Failure else
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'an empty line begins a paragraph', code: `class Shop {
/**
* One.
*
* Two.
* <p>
* Three.
*
* <ul>
* <li>four
* </ul>
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * <p>
     * Two.
     * <p>
     * Three.
     *
     * <ul>
     * <li>four
     * </ul>
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'no <p> is put in', style: { JD_P_AT_EMPTY_LINES: false }, code: `class Shop {
/**
* One.
*
* Two.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * Two.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'empty lines go', style: { JD_KEEP_EMPTY_LINES: false }, code: `class Shop {
/**
* One.
*
* Two.
*
*
* @return three
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * Two.
     *
     * @return three
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'code keeps its shape', code: `class Shop {
/**
* One.
* <pre>
*    if (a) {
*      b();
*    }
* </pre>
*    Two.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * <pre>
     *    if (a) {
     *      b();
     *    }
     * </pre>
     * Two.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a list keeps its depths', code: `class Shop {
/**
* One.
* <ul>
*   <li>two
*     three
* </ul>
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * <ul>
     *   <li>two
     *     three
     * </ul>
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'links', code: `class Shop {
/**
* {@link Shop#sell(int,String) sold} {@code a,b}
* @see Shop#sell(int,String)
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * {@link Shop#sell(int, String) sold} {@code a,b}
     *
     * @see Shop#sell(int, String)
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'something to do keeps its shape', code: `class Shop {
/**
* TODO one
*      two
*
* three
*    four
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * TODO one
     *      two
     * <p>
     * three
     * four
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a comment of one line', code: `class Shop {
/** One. */
int open;
/**    Two.*/
int closed;
/***/
int more;
}
`, to: `
class Shop {
    /**
     * One.
     */
    int open;
    /**
     * Two.
     */
    int closed;
    /***/
    int more;
}
` },
  { name: 'a comment of one line does not stay on it', style: { JD_DO_NOT_WRAP_ONE_LINE_COMMENTS: false }, code: `class Shop {
/** One. */
int open;
}
`, to: `
class Shop {
    /**
     * One.
     */
    int open;
}
` },
  { name: 'no columns and no empty lines', style: { JD_ALIGN_PARAM_COMMENTS: false, JD_ALIGN_EXCEPTION_COMMENTS: false, JD_ADD_BLANK_AFTER_DESCRIPTION: false }, code: `class Shop {
/**
* Sells goods.
* @throws Closed when it is closed
* @return how many are left
* @param count how many
* @since 3
* @param name of whom
* @author Solo
* @throws Failure else
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * Sells goods.
     * @param count how many
     * @param name of whom
     * @return how many are left
     * @throws Closed when it is closed
     * @throws Failure else
     * @author Solo
     * @since 3
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'empty lines behind the parameters and the result', style: { JD_ADD_BLANK_AFTER_PARM_COMMENTS: true, JD_ADD_BLANK_AFTER_RETURN: true }, code: `class Shop {
/**
* Sells goods.
* @throws Closed when it is closed
* @return how many are left
* @param count how many
* @since 3
* @param name of whom
* @author Solo
* @throws Failure else
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * Sells goods.
     *
     * @param count how many
     * @param name  of whom
     *
     * @return how many are left
     *
     * @throws Closed  when it is closed
     * @throws Failure else
     * @author Solo
     * @since 3
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'descriptions on lines of their own', style: { JD_PARAM_DESCRIPTION_ON_NEW_LINE: true }, code: `class Shop {
/**
* Sells goods.
* @throws Closed when it is closed
* @return how many are left
* @param count how many
* @since 3
* @param name of whom
* @author Solo
* @throws Failure else
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * Sells goods.
     *
     * @param count
     *         how many
     * @param name
     *         of whom
     * @return how many are left
     * @throws Closed
     *         when it is closed
     * @throws Failure
     *         else
     * @author Solo
     * @since 3
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'further lines of a tag', style: { JD_INDENT_ON_CONTINUATION: true, JD_ALIGN_PARAM_COMMENTS: false }, code: `class Shop {
/**
* One.
* @param count how
* many
* @return what
* is left
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @param count how
     *         many
     * @return what
     *         is left
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'tags without a description', style: { JD_KEEP_EMPTY_PARAMETER: false, JD_KEEP_EMPTY_RETURN: false, JD_KEEP_EMPTY_EXCEPTION: false }, code: `class Shop {
/**
* One.
* @param count
* @return
* @throws Failure
* @what is this
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @what is this
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'tags that nobody knows go', style: { JD_KEEP_INVALID_TAGS: false }, code: `class Shop {
/**
* One.
* @what is this
* @return two
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @return two
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: '@exception', style: { JD_USE_THROWS_NOT_EXCEPTION: false }, code: `class Shop {
/**
* One.
* @exception Failure two
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @exception Failure two
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'without asterisks', style: { JD_LEADING_ASTERISKS_ARE_ENABLED: false }, code: `class Shop {
/**
* One.
* Two.
* @return three
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     One.
     Two.

     @return three
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'filled up to the margin', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/**
* One two three four five six seven eight nine ten.
* Eleven.
*
* @param count twelve thirteen fourteen fifteen sixteen
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One two three four five six seven eight
     * nine ten. Eleven.
     *
     * @param count twelve thirteen fourteen
     *              fifteen sixteen
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'broken at the margin with the lines of the text', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50, JD_PRESERVE_LINE_FEEDS: true }, code: `class Shop {
/**
* One two three four five six seven eight nine ten.
* Eleven.
* Twelve.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One two three four five six seven eight
     * nine ten.
     * Eleven.
     * Twelve.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'inside of a method it stays', code: `class Shop {
void a() {
/**
   * One.
* @return two */
int b;
}
}
`, to: `
class Shop {
    void a() {
/**
 * One.
 * @return two */
        int b;
    }
}
` },
  { name: 'Markdown', code: `class Shop {
   /// One.
/// - two
///   three
int a;
}
`, to: `
class Shop {
    /// One.
    /// - two
    ///   three
    int a;
}
` },
]);

layoutCases('other comments', [
  { name: 'at the end of a line', code: `class A {int a;// one
int b; /* two */ int c;   //three
}
`, to: `
class A {
    int a;// one
    int b; /* two */
    int c;   //three
}
` },
  { name: 'in lists and before braces', code: `class A {void a(int b, // one
/* two */ int c) /* three */ { // four
d(/* five */ e,f /* six */);
} // seven
}
`, to: `
class A {
    void a(int b, // one
            /* two */ int c) /* three */ { // four
        d(/* five */ e, f /* six */);
    } // seven
}
` },
  { name: 'of more lines', code: `class A {
/*
   One.
     Two.
 */
int a;
   /*
    * Three.
    */
   int b;
}
`, to: `
class A {
    /*
       One.
         Two.
     */
    int a;
    /*
     * Three.
     */
    int b;
}
` },
  { name: 'between statements', code: `class A {void a(){
// one
b();

// two

c();
if(d){
// three
}else{ // four
}
// five
}}
`, to: `
class A {
    void a() {
// one
        b();

// two

        c();
        if (d) {
// three
        } else { // four
        }
// five
    }
}
` },
  { name: 'at the begin and the end of a file', code: `// one


/* two */
package a;

// three
import b.C;
// four
class D {
}
// five
`, to: `
// one


/* two */
package a;

// three

import b.C;

// four
class D {
}
// five
` },
]);

layoutCases('only a part may change', [
  { name: 'a statement', code: `class A {
void a(){
b( 1,2 );
«c( 3,4 );»
d( 5,6 );
}
}
`, to: `
class A {
void a(){
b( 1,2 );
    c(3, 4);
d( 5,6 );
}
}
` },
  { name: 'two lines', code: `class A {
int a=1;
«int b=2;
int c=3;»
int d=4;
}
`, to: `
class A {
int a=1;
    int b = 2;
    int c = 3;
int d=4;
}
` },
  { name: 'the end of a file', code: `class A {
int a=1;
}
class B {
«int c=2;
}»`, to: `
class A {
int a=1;
}
class B {
    int c = 2;
}` },
  { name: 'nothing to change there', code: `class A {
    int «a»;
int b;
}
`, to: `
class A {
    int a;
int b;
}
` },
]);

layoutCases('code that does not parse', [
  { name: 'a method without its end', code: `class A {
void a() {
b( 1,2 );
if (c) {
d();
}
`, to: `
class A {
    void a() {
        b(1, 2);
        if (c) {
            d();
        }
` },
  { name: 'an expression that ends too early', code: `class A {
void a() {
b( 1, );
int c=;
d( 2,3 );
}
}
`, to: `
class A {
    void a() {
        b(1, );
        int c = ;
        d(2, 3);
    }
}
` },
  { name: 'a brace too many', code: `class A {
void a() {
b();
}
}
}
class C {
int d;
}
`, to: `
class A {
    void a() {
        b();
    }
}
}

class C {
    int d;
}
` },
  { name: 'words behind the quotes of a text block', code: `class Shop {
String a = """ tea
   one
     two
   """+b;
String b="""  
one""";}
`, to: `
class Shop {
    String a = """ tea
            one
              two
            """ + b;
    String b = """  
            one""";
}
` },
  { name: 'a text block without its end', code: `class Shop{int a=1;String b="""
  one
   two;int c=1;}
`, to: `
class Shop {
    int a = 1;
    String b = """
  one
   two;int c=1;}
` },
  { name: 'a semicolon too few', code: 'class Shop{void sell(){return return tea;}int;int a(int b,){}}', to: `
class Shop {
    void sell() {
        return return tea;
    }

    int;

    int a(int b,) {
    }
}` },
  { name: 'words that mean nothing', code: `class A {
what is this ???
void a() {
b();
}
}
`, to: `
class A {
    what is this???

    void a() {
        b();
    }
}
` },
]);

layoutCases('other line ends', [
]);

layoutCases('JavaDoc: lists, code and paragraphs', [
  { name: 'the blanks that all lines of a list have in common go', code: `class Shop {
/**
* Goods:
*     <ul>
*       <li>tea
*         green
*     </ul>
*    and more
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * Goods:
     *  <ul>
     *    <li>tea
     *      green
     *  </ul>
     * and more
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a table and a list of terms', code: `class Shop {
/**
* <table>
*     <tr>
*       <td>tea
* </table>
*
* <dl>
*    <dt>one
*      <dd>two
* </dl>
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * <table>
     *     <tr>
     *       <td>tea
     * </table>
     *
     * <dl>
     *    <dt>one
     *      <dd>two
     * </dl>
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'tags behind a list', isUnstable: true, code: `class Shop {
/**
* <ul>
* <li>tea
* </ul>
* @return one
*    @param count two
*  @see Shop
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * <ul>
     * <li>tea
     * </ul>
     *
     * @return one
     * @param count two
     * @see Shop
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'empty lines within a list get no <p>', code: `class Shop {
/**
* One.
*
* <ul>
* <li>two
*
* <li>three
* </ul>
*
* Four.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * <ul>
     * <li>two
     *
     * <li>three
     * </ul>
     * <p>
     * Four.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: '<P> is written small', code: `class Shop {
/**
* One.
* <P>
* Two.
* <P/>
* Three.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * <p>
     * Two.
     * <p/>
     * Three.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: '<P> stays with its </P>', code: `class Shop {
/**
* One.
* <P>
* Two.</p>
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * <P>
     * Two.</p>
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a paragraph is begun only once', code: `class Shop {
/**
* One.
*
* <p>Two.
*
* <h2>Three</h2>
*
* <b>four</b>
*
* {@code five}
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * <p>Two.
     *
     * <h2>Three</h2>
     *
     * <b>four</b>
     * <p>
     * {@code five}
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'an empty line in code', code: `class Shop {
/**
* <pre>
* a
*
*    b
* </pre>
*
* c
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * <pre>
     * a
     *
     *    b
     * </pre>
     * <p>
     * c
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'code in the text of a tag', code: `class Shop {
/**
* One.
* @return <pre>
*    a
*      b
*    </pre>
*    two
* @since 3
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * @return <pre>
     *    a
     *      b
     *    </pre>
     * two
     *
     * @since 3
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: '{@code} over several lines', code: `class Shop {
/**
* One {@code
*    a
*      b
* } two
*    three
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One {@code
     * a
     * b
     * } two
     * three
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'what is to be done, then tags', code: `class Shop {
/**
* One.
* FIXME two
*     three
* @return four
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * FIXME two
     *     three
     *
     * @return four
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'tabs behind the stars', code: `class Shop {
/**
* One	two.
* <pre>
*	three
* 		four
* </pre>
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One	two.
     * <pre>
     * 	three
     * 		four
     * </pre>
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a snippet whose last line has more than the brace', code: `class Shop {
/**
* One.
* {@snippet :
*    open()
*       .close(); }
* two
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * {@snippet :
     *    open()
     * .close(); }
     * two
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'the same behind a list', code: `class Shop {
/**
* <ul>
* <li>one
* </ul>
* {@snippet :
*    open()
*       .close(); }
* two
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * <ul>
     * <li>one
     * </ul>
     * {@snippet :
     *    open()
     *       .close(); }
     * two
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'several empty lines at the end', code: `class Shop {
/**
* One.
*
*
* @return two
*
*
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @return two
     *
     *
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'the first line stands beside the stars', code: `class Shop {
/** One
* two

* three */
int open;
}
`, to: `
class Shop {
    /**
     * One
     * two
     * <p>
     * three
     */
    int open;
}
` },
  { name: 'lines without stars', code: `class Shop {
/**
One
   two
@since 3
   four
*/
int open;
}
`, to: `
class Shop {
    /**
     * One
     * two
     *
     * @since 3
     * four
     */
    int open;
}
` },
  { name: 'nothing but empty lines', code: `class Shop {
/**

*/
int open;
/** */
int closed;
/**
*
*/
int more;
}
`, to: `
class Shop {
    /**
     *
     */
    int open;
    /**
     *
     */
    int closed;
    /**
     *
     */
    int more;
}
` },
]);

layoutCases('JavaDoc: tags and their values', [
  { name: 'types in parentheses are read as code', code: `class Shop {
/**
* {@link Shop#sell(int  a ,String)  the  sale}
* @see   Shop#sell(int,  String)  the  sale
* @see   <a href="x">y  z</a>
* @custom   Shop(a,b)  c  d
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * {@link Shop#sell(int  a, String)  the  sale}
     *
     * @custom Shop(a, b)  c  d
     * @see Shop#sell(int, String)  the  sale
     * @see <a href="x">y  z</a>
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'text keeps its blanks', code: `class Shop {
/**
* @return   one  two
* @deprecated   three  four
* @author   Solo  <solo@example.invalid>
* @param count   five  six
* @throws Closed   seven  eight
* @since   9  a
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @param count five  six
     * @return one  two
     * @throws Closed seven  eight
     * @author Solo  <solo@example.invalid>
     * @since 9  a
     * @deprecated three  four
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'the name stands below the tag', code: `class Shop {
/**
* @param
*    count one
* @throws
*    Closed
*    two
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @param count one
     * @throws Closed two
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: '{@inheritDoc} behind @param', code: `class Shop {
/**
* One.
* @param {@inheritDoc}
* @return {@inheritDoc}
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @param {@inheritDoc}
     * @return {@inheritDoc}
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'further lines of parameters stand below the first one', code: `class Shop {
/**
* @param count one
* two
*
* three
* @param name
* @throws Closed four
* five
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @param count one
     *              two
     *              <p>
     *              three
     * @param name
     * @throws Closed four
     *                five
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'the parameters of types', code: `class Shop {
/**
* One.
* @param <T>  goods
* @param count two
*/
<T> int sell(int count) {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @param <T>   goods
     * @param count two
     */
    <T> int sell(int count) {
    }
}
` },
  { name: 'the order of the parameters stays', code: `class Shop {
/**
* One.
* @param name two
* @param count three
* @param other four
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @param name  two
     * @param count three
     * @param other four
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a tag twice', code: `class Shop {
/**
* One.
* @see Shop
* @return two
* @see Closed
* @param count three
* @see Failure
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @param count three
     * @return two
     * @see Shop
     * @see Closed
     * @see Failure
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a parameter without a description goes, one with a description stays', style: { JD_KEEP_EMPTY_PARAMETER: false }, code: `class Shop {
/**
* One.
* @param count
* @param name two
* @param
*    other
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @param name two
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'an exception without a description goes', style: { JD_KEEP_EMPTY_EXCEPTION: false }, code: `class Shop {
/**
* One.
* @throws Closed
* @throws Failure two
* @exception Other
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @throws Failure two
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: '@return without a description goes', style: { JD_KEEP_EMPTY_RETURN: false }, code: `class Shop {
/**
* One.
* @return
* @since 2
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @since 2
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'nothing is left', style: { JD_KEEP_EMPTY_PARAMETER: false, JD_KEEP_INVALID_TAGS: false }, code: `class Shop {
/**
* @param count
* @custom one
*/
void sell(int count) {
}
/// @param count
void buy(int count) {
}
}
`, to: `
class Shop {
    /**
     *
     */
    void sell(int count) {
    }

    ///
    void buy(int count) {
    }
}
` },
  { name: 'an empty line behind the only parameter and the result', style: { JD_ADD_BLANK_AFTER_PARM_COMMENTS: true, JD_ADD_BLANK_AFTER_RETURN: true }, code: `class Shop {
/**
* One.
* @param count two
* @return three
* @since 4
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @param count two
     *
     * @return three
     *
     * @since 4
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'no empty line behind the description', style: { JD_ADD_BLANK_AFTER_DESCRIPTION: false }, code: `class Shop {
/**
* One.
* @param count two
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     * @param count two
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: '@exception and @throws', style: { JD_USE_THROWS_NOT_EXCEPTION: true }, code: `class Shop {
/**
* One.
* @exception Closed two
* @throws Failure three
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @throws Closed  two
     * @throws Failure three
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'only the parameters stand in columns', style: { JD_ALIGN_EXCEPTION_COMMENTS: false }, code: `class Shop {
/**
* @param count one
* @param name two
* @throws Closed three
* @throws Other four
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @param count one
     * @param name  two
     * @throws Closed three
     * @throws Other four
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'only the exceptions stand in columns', style: { JD_ALIGN_PARAM_COMMENTS: false }, code: `class Shop {
/**
* @param count one
* @param name two
* @throws Closed three
* @throws Other four
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @param count one
     * @param name two
     * @throws Closed three
     * @throws Other  four
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'descriptions below their names', style: { JD_PARAM_DESCRIPTION_ON_NEW_LINE: true }, code: `class Shop {
/**
* One.
* @param count two
* three
* @param name
* @throws Closed four
* @return five
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One.
     *
     * @param count
     *         two
     *         three
     * @param name
     * @return five
     * @throws Closed
     *         four
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'further lines are indented', style: { JD_INDENT_ON_CONTINUATION: true }, code: `class Shop {
/**
* One
* two.
* @param count three
* four
* @return five
* six
* @since 7
* 8
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One
     * two.
     *
     * @param count three
     *              four
     * @return five
     *         six
     * @since 7
     *         8
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
]);

layoutCases('JavaDoc: the right margin', [
  { name: 'paragraphs are joined and broken', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/**
* One two three four
* five six seven eight nine ten eleven
* twelve.
*
* Thirteen
* fourteen.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One two three four five six seven eight
     * nine ten eleven twelve.
     * <p>
     * Thirteen fourteen.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'tags of HTML begin a paragraph', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/**
* One two
* <p>three
* four
* <h2>five</h2>
* six
* <br>
* seven eight nine ten eleven twelve thirteen
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One two
     * <p>three
     * four
     * <h2>five</h2>
     * six
     * <br>
     * seven eight nine ten eleven twelve
     * thirteen
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a list stays', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/**
* One two three four five six seven eight nine ten
* <ul>
* <li>one two three four five six seven eight nine ten
* </ul>
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One two three four five six seven eight
     * nine ten
     * <ul>
     * <li>one two three four five six seven eight nine ten
     * </ul>
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a link is not broken', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/**
* One two three four five {@link Shop#sell(int,String) six seven} eight nine
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One two three four five
     * {@link Shop#sell(int, String) six seven}
     * eight nine
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a word that is too long', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/**
* One Abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz two
* three
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One
     * Abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz
     * two three
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'parameters and exceptions', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/**
* @param count one two three four five six seven eight
* @param name nine
* @throws Closed ten eleven twelve thirteen fourteen
* @return one two three four five six seven eight nine ten
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @param count one two three four five six
     *              seven eight
     * @param name  nine
     * @return one two three four five six seven
     * eight nine ten
     * @throws Closed ten eleven twelve thirteen
     *                fourteen
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'behind the name of a tag the first line is a little longer or not', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 44 }, code: `class Shop {
/**
* @since one two three four five six s <b>seven</b> eight
* nine ten
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @since one two three four five six s
     * <b>seven</b> eight nine ten
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'parameters without columns', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50, JD_ALIGN_PARAM_COMMENTS: false }, code: `class Shop {
/**
* @param count one two three four five six seven eight
* nine ten
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @param count one two three four five six
     * seven eight nine ten
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'descriptions below their names', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50, JD_PARAM_DESCRIPTION_ON_NEW_LINE: true }, code: `class Shop {
/**
* @param count one two three four five six seven eight nine ten eleven
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @param count
     *         one two three four five six seven
     *         eight nine ten eleven
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'further lines are indented', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50, JD_INDENT_ON_CONTINUATION: true }, code: `class Shop {
/**
* @return one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * @return one two three four five six seven
     *         eight nine ten eleven twelve
     *         thirteen fourteen fifteen
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'the lines stay while all have room', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50, JD_PRESERVE_LINE_FEEDS: true }, code: `class Shop {
/**
* One two three four five six seven eight ab
* ten.
* @return a
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One two three four five six seven eight ab
     * ten.
     *
     * @return a
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'one line without room: those that just fill it are broken too', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50, JD_PRESERVE_LINE_FEEDS: true }, code: `class Shop {
/**
* One two three four five six seven eight abc
* One two three four five six seven eight nine ten.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * One two three four five six seven eight
     * abc
     * One two three four five six seven eight
     * nine ten.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'without stars there is more room', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50, JD_LEADING_ASTERISKS_ARE_ENABLED: false }, code: `class Shop {
/**
* One two three four five six seven eight nine ten eleven twelve
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     One two three four five six seven eight nine
     ten eleven twelve
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'three slashes', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/// One two three four five six seven eight nine ten
/// eleven
///
/// - twelve
/// - thirteen fourteen fifteen sixteen seventeen eighteen
///
/// @param count one two three four five six seven eight nine
int sell(int count, String name) throws Closed {
}
}
`, to: `
class Shop {
    /// One two three four five six seven eight
    /// nine ten eleven
    ///
    /// - twelve
    /// - thirteen fourteen fifteen sixteen
    /// seventeen eighteen
    ///
    /// @param count one two three four five six
    /// seven eight nine
    int sell(int count, String name) throws Closed {
    }
}
` },
  { name: 'three slashes: every tag goes, the empty lines stay', style: { JD_KEEP_EMPTY_PARAMETER: false, JD_KEEP_EMPTY_RETURN: false }, code: `class Shop {
/// @param count
/// @return
///
int sell(int count, String name) throws Closed {
}
}
`, to: `
class Shop {
    ///
    ///
    int sell(int count, String name) throws Closed {
    }
}
` },
  { name: 'three slashes with the lines kept', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50, JD_PRESERVE_LINE_FEEDS: true }, code: `class Shop {
/// One two three four five six seven eight nine ten
/// eleven
///    twelve
int sell(int count, String name) throws Closed {
}
}
`, to: `
class Shop {
    /// One two three four five six seven eight
    /// nine ten
    /// eleven
    ///    twelve
    int sell(int count, String name) throws Closed {
    }
}
` },
  { name: 'a line comment and a block comment have no margin', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
void sell(int a, int b) {
// one two three four five six seven eight nine ten
/* one two three four five six seven eight nine ten */
buy();
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
// one two three four five six seven eight nine ten
        /* one two three four five six seven eight nine ten */
        buy();
    }
}
` },
]);

layoutCases('JavaDoc without stars', [
  { name: 'the lines stand one blank deeper', style: { JD_LEADING_ASTERISKS_ARE_ENABLED: false }, code: `class Shop {
/**
* One.
*
* Two.
* @param count three
* @return four
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     One.
     <p>
     Two.

     @param count three
     @return four
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'lines within a link and types in parentheses', style: { JD_LEADING_ASTERISKS_ARE_ENABLED: false }, code: `class Shop {
/**
* One {@link Shop
* two} three
* four {@link Shop#sell(int,
* String)}
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     One {@link Shop
    two} three
     four {@link Shop#sell(int,
            String)}
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'in the first column nothing stands between the last tag and the end', style: { JD_LEADING_ASTERISKS_ARE_ENABLED: false }, code: `/**
 * One.
 * @since 2
 */
class Shop {
}
`, to: `
/**
 One.

 @since 2 */
class Shop {
}
` },
  { name: 'in the first column without tags', style: { JD_LEADING_ASTERISKS_ARE_ENABLED: false }, code: `/**
 * One.
 * Two.
 */
class Shop {
}
`, to: `
/**
 One.
 Two.
 */
class Shop {
}
` },
]);

layoutCases('JavaDoc that is switched off', [
  { name: 'blanks at the end of a line stay behind a text', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
/** 
* One  
*   two 
* @since 
* @param count  
*  
* three */
int open;
}
`, to: `
class Shop {
    /**
     * One  
     *   two 
     * @since
     * @param count
     *
     * three */
    int open;
}
` },
  { name: 'lines without stars', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
/**
One {@code a
b} c
   d
@since 1
   two
* three
*/
int open;
}
`, to: `
class Shop {
    /**
     One {@code a
    b} c
     d
     @since 1
     two
      * three
     */
    int open;
}
` },
  { name: 'free lines before one with a star go', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
/**
* One


* two

three
*/
int open;
}
`, to: `
class Shop {
    /**
     * One
     * two

     three
     */
    int open;
}
` },
  { name: 'three slashes', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
///   One  
///two
   /// @param   count
int open;
}
`, to: `
class Shop {
    ///   One  
    ///two
    /// @param   count
    int open;
}
` },
]);

layoutCases('Comments with three slashes', [
  { name: 'tags get an order, an empty line gets no <p>', code: `class Shop {
/// One.
///
/// Two.
/// @return three
/// @param count four
/// @param name five
int sell(int count, String name) throws Closed {
}
}
`, to: `
class Shop {
    /// One.
    ///
    /// Two.
    ///
    /// @param count four
    /// @param name  five
    /// @return three
    int sell(int count, String name) throws Closed {
    }
}
` },
  { name: 'lists and quotations keep their depth', code: `class Shop {
/// One:
///   - two
///     three
///   1. four
/// > five
///
///     six
int sell(int count, String name) throws Closed {
}
}
`, to: `
class Shop {
    /// One:
    ///   - two
    ///     three
    ///   1. four
    /// > five
    ///
    ///     six
    int sell(int count, String name) throws Closed {
    }
}
` },
  { name: 'code keeps its shape', code: `class Shop {
/// One.
/// \`\`\`java
///    if (a) {
///      b();
///
///    }
/// \`\`\`
///    @return two
/// ~~~
///   @see c
/// ~~~
/// @return three
int sell(int count, String name) throws Closed {
}
}
`, to: `
class Shop {
    /// One.
    /// \`\`\`java
    ///    if (a) {
    ///      b();
    ///
    ///    }
    /// \`\`\`
    ///
    /// @return two
    /// ~~~
    ///   @see c
    /// ~~~
    /// @return three
    int sell(int count, String name) throws Closed {
    }
}
` },
  { name: 'a line of dashes and a table', code: `class Shop {
/// One
/// ---
/// | a | b  |
/// |---|----|
/// | c | d  |
int sell(int count, String name) throws Closed {
}
}
`, to: `
class Shop {
    /// One
    /// ---
    /// | a | b  |
    /// |---|----|
    /// | c | d  |
    int sell(int count, String name) throws Closed {
    }
}
` },
  { name: 'a banner is one', code: `class Shop {
int open;

////////////////

void sell() {
}
}
`, to: `
class Shop {
    int open;

    /// /////////////

    void sell() {
    }
}
` },
  { name: 'a line without a blank and an empty one', code: `class Shop {
///One
///
///   two
int open;
}
`, to: `
class Shop {
    /// One
    ///
    ///   two
    int open;
}
` },
  { name: 'without <p>, without empty lines', style: { JD_KEEP_EMPTY_LINES: false }, code: `class Shop {
/// One.
///
/// Two.
///
/// @return three
int sell(int count, String name) throws Closed {
}
}
`, to: `
class Shop {
    /// One.
    /// Two.
    ///
    /// @return three
    int sell(int count, String name) throws Closed {
    }
}
` },
  { name: 'before a class and a package', code: `/// One.
///
/// @since 2
package shop;
/// Two.
/// @param <T>   goods
class Shop<T> {
}
`, to: `
/// One.
///
/// @since 2
package shop;

/// Two.
///
/// @param <T> goods
class Shop<T> {
}
` },
]);

layoutCases('Comments at every place', [
  { name: 'behind and above members', code: `class Shop {
int a;//one
//two
int b;/*three*/int c;
/* four */int d;
// five

// six
void e() {} // seven
// eight
}
// nine
`, to: `
class Shop {
    int a;//one
    //two
    int b;/*three*/
    int c;
    /* four */ int d;
// five

    // six
    void e() {
    } // seven
// eight
}
// nine
` },
  { name: 'in the head of a class', code: `class Shop // one
{
}
class Tea /* two */ extends Shop // three
implements Goods, // four
Leaf {
}
`, to: `
class Shop // one
{
}

class Tea /* two */ extends Shop // three
        implements Goods, // four
        Leaf {
}
` },
  { name: 'in the head of a method', code: `class Shop {
void sell(int a, // one
// two
int b /* three */,
int c) // four
throws Closed, // five
Failure {
}
void buy(/* six */) {
}
void give(// seven
) {
}
}
`, to: `
class Shop {
    void sell(int a, // one
// two
              int b /* three */,
              int c) // four
            throws Closed, // five
            Failure {
    }

    void buy(/* six */) {
    }

    void give(// seven
    ) {
    }
}
` },
  { name: 'behind annotations', code: `class Shop {
@Deprecated // one
void sell() {
}
@Deprecated // two
int a;
@Deprecated /* three */
void buy() {
}
@Deprecated
// four
public void give() {
}
public // five
void take() {
}
}
`, to: `
class Shop {
    @Deprecated
        // one
    void sell() {
    }

    @Deprecated // two
    int a;

    @Deprecated /* three */
    void buy() {
    }

    @Deprecated
// four
    public void give() {
    }

    public // five
    void take() {
    }
}
` },
  { name: 'between the variables of a field', code: `class Shop {
int a
// one
, b,
// two
c;
int d /* three */, e;
}
`, to: `
class Shop {
    int a
// one
            , b,
    // two
    c;
    int d /* three */, e;
}
` },
  { name: 'in statements', code: `class Shop {
void sell(int a, int b) {
if (a > b) // one
{
buy();
} // two
else // three
{
}
if (a < b)
// four
buy();
while (a > b) /* five */ buy();
for (; ; ) { // six
}
do { /* seven */ } while (a > b);
return; // eight
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        if (a > b) // one
        {
            buy();
        } // two
        else // three
        {
        }
        if (a < b)
// four
            buy();
        while (a > b) /* five */ buy();
        for (; ; ) { // six
        }
        do { /* seven */ } while (a > b);
        return; // eight
    }
}
` },
  { name: 'in a switch', code: `class Shop {
void sell(int a, int b) {
switch (a) {
// one
case 1: // two
buy();
// three
case 2:
// four
buy();
break;
default:
// five
}
int c = switch (b) {
// six
case 1 -> 2; // seven
default -> /* eight */ 3;
};
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        switch (a) {
// one
            case 1: // two
                buy();
// three
            case 2:
// four
                buy();
                break;
            default:
// five
        }
        int c = switch (b) {
// six
            case 1 -> 2; // seven
            default -> /* eight */ 3;
        };
    }
}
` },
  { name: 'in calls and lists', code: `class Shop {
void sell(int a, int b) {
buy(a, // one
b /* two */,
// three
4);
int[] c = {1, // two
// three
4 /* five */,
/* six */ 7};
buy(// eight
9);
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        buy(a, // one
                b /* two */,
// three
                4);
        int[] c = {1, // two
// three
                4 /* five */,
/* six */ 7};
        buy(// eight
                9);
    }
}
` },
  { name: 'in a chain of calls', code: `class Shop {
void sell(int a, int b) {
shop.open() // one
.sell() /* two */
// three
.buy()
.close();
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.open() // one
                .sell() /* two */
// three
                .buy()
                .close();
    }
}
` },
  { name: 'in an expression', code: `class Shop {
void sell(int a, int b) {
int c = a // one
+ b /* two */ * 3
// three
+ 4;
int d = a > b // four
? a
// five
: b;
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        int c = a // one
                + b /* two */ * 3
// three
                + 4;
        int d = a > b // four
                ? a
// five
                : b;
    }
}
` },
  { name: 'of an enum', code: `enum Size {
// one
SMALL, // two
/* three */ BIG(1) // four
{ // five
},
// six
HUGE // seven
; // eight
int a;
}
`, to: `
enum Size {
    // one
    SMALL, // two
    /* three */ BIG(1) // four
            { // five
            },
    // six
    HUGE // seven
    ; // eight
    int a;
}
` },
  { name: 'a block comment of several lines', code: `class Shop {
/* one
two
   three */
int a;
/*
* four
* five
*/
int b;
      /*
        six
          seven
      */
int c;
}
`, to: `
class Shop {
    /* one
    two
       three */
    int a;
    /*
     * four
     * five
     */
    int b;
    /*
      six
        seven
    */
    int c;
}
` },
  { name: 'before the package and the imports', code: `/*
 * One
   * two
 */

// three
package shop;
// four

import java.util.List;
// five
class Shop {
List<String> a; // six
}
`, to: `
/*
 * One
 * two
 */

// three
package shop;
// four

import java.util.List;

// five
class Shop {
    List<String> a; // six
}
` },
  { name: 'a blank is put in front of the text', style: { LINE_COMMENT_ADD_SPACE_ON_REFORMAT: true }, code: `class Shop {
void sell(int a, int b) {
//one
//  two
//3
//,four
//
//'five
buy(); //six
//noinspection all
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
// one
//  two
// 3
//,four
//
//'five
        buy(); // six
// noinspection all
    }
}
` },
  { name: 'blank lines before constants with a comment', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 0, KEEP_BLANK_LINES_IN_CODE: 1 }, code: `enum Size {
/** One. */
SMALL,


/** Two. */
BIG,


// three
HUGE,


NONE
}
`, to: `
enum Size {
    /**
     * One.
     */
    SMALL,

    /**
     * Two.
     */
    BIG,
    // three
    HUGE,
    NONE
}
` },
  { name: 'blank lines around comments', style: { KEEP_BLANK_LINES_IN_DECLARATIONS: 1, KEEP_BLANK_LINES_IN_CODE: 1, KEEP_BLANK_LINES_BEFORE_RBRACE: 0 }, code: `class Shop {
int a;



// one



int b;
/** Two. */



void sell() {



// three



}



// four



}
`, to: `
class Shop {
    int a;

// one

    int b;

    /**
     * Two.
     */

    void sell() {

// three

    }

// four
}
` },
]);

layoutCases('Comments in the first column', [
  { name: 'they stay there', code: `class Shop {
// one
int a;
/* two */
int b;
  // three
void sell(int c,
// four
int d) {
// five
buy();
/* six
seven */
}
}
`, to: `
class Shop {
    // one
    int a;
    /* two */
    int b;

    // three
    void sell(int c,
// four
              int d) {
// five
        buy();
/* six
seven */
    }
}
` },
  { name: 'they are indented', style: { KEEP_FIRST_COLUMN_COMMENT: false }, isUnstable: true, code: `class Shop {
// one
int a;
/* two */
int b;
void sell(int c,
// three
int d) {
// four
buy();
/* five
six */
}
}
`, to: `
class Shop {
    // one
    int a;
    /* two */
    int b;

    void sell(int c,
            // three
              int d) {
        // four
        buy();
/* five
six */
    }
}
` },
  { name: 'nothing is aligned with them', style: { ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true, ALIGN_MULTILINE_BINARY_OPERATION: true }, code: `class Shop {
void sell(int a, int b) {
buy(
// one
a,
b);
int c = a
// two
+ b;
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        buy(
// one
                a,
                b);
        int c = a
// two
                + b;
    }
}
` },
  { name: 'but the calls of a chain are', style: { ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class Shop {
void sell(int a, int b) {
shop.open()
// one
.sell()
.close();
shop
// two
.sell()
.close();
shop.open() // three
.close();
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.open()
// one
            .sell()
            .close();
        shop
// two
.sell()
.close();
        shop.open() // three
            .close();
    }
}
` },
  { name: 'a block comment before a class or a lambda in a list', code: `class Shop {
void sell(int a, int b) {
buy(
/* one */ new Tea() {
int a;
});
shop.open()
/* two */.each(c -> {
sell();
});
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        buy(
                /* one */ new Tea() {
                    int a;
                });
        shop.open()
/* two */.each(c -> {
            sell();
        });
    }
}
` },
  { name: 'arguments are not aligned with a comment before them', style: { ALIGN_MULTILINE_PARAMETERS_IN_CALLS: true }, code: `class Shop {
void sell(int a, int b) {
buy( // one
a,
b);
buy(a, // two
b);
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        buy( // one
                a,
                b);
        buy(a, // two
            b);
    }
}
` },
  { name: 'but the elements of an array are', style: { ALIGN_MULTILINE_ARRAY_INITIALIZER_EXPRESSION: true }, code: `class Shop {
void sell(int a, int b) {
int[] c = {
// one
1, 2,
3};
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        int[] c = {
// one
1, 2,
3};
    }
}
` },
  { name: 'they are not aligned themselves', style: { KEEP_FIRST_COLUMN_COMMENT: false }, isUnstable: true, code: `class Shop {
void sell(int a,
// one
int b,
  // two
int c) {
}
}
`, to: `
class Shop {
    void sell(int a,
            // one
              int b,
              // two
              int c) {
    }
}
` },
  { name: 'documentation is indented all the same', code: `class Shop {
/** One. */
int a;
/// two
int b;
}
`, to: `
class Shop {
    /**
     * One.
     */
    int a;
    /// two
    int b;
}
` },
  { name: 'the names behind them', code: `class Shop implements
// one
Goods,
Leaf {
void sell() throws
// two
Closed, Failure {
}
}
`, to: `
class Shop implements
// one
        Goods,
        Leaf {
    void sell() throws
// two
            Closed, Failure {
    }
}
` },
]);

layoutCases('Parts that nothing changes', [
  { name: 'from @formatter:off to @formatter:on', code: `class Shop {
int a ;
// @formatter:off
int   b ;
   int c ;
// @formatter:on
int d ;
}
`, to: `
class Shop {
    int a;
    // @formatter:off
int   b ;
   int c ;
// @formatter:on
int d;
}
` },
  { name: 'to the end of the file', code: `class Shop {
void sell(int a, int b) {
buy( ) ;
//@formatter:off
buy( ) ;
}
  int   e ;
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        buy();
//@formatter:off
buy( ) ;
}
  int   e ;
}
}
` },
  { name: 'in a block comment, in any case', code: `class Shop {
/* @formatter:off */
int   a ;
/* @formatter:on */
int b ;
/* @FORMATTER:OFFICE */
int   c ;
}
`, to: `
class Shop {
    /* @formatter:off */
int   a ;
/* @formatter:on */
int b;
    /* @FORMATTER:OFFICE */
int   c ;
}
` },
  { name: 'JavaDoc that is only partly chosen', code: `class Shop {
    /**
     *   One.  
     * @return  «two
     */
    int   a() {
        return  1;
    }

    /**  three */»
    int   b;
}
`, to: `
class Shop {
    /**
     *   One.  
     * @return  two
     */
    int a() {
        return 1;
    }

    /**
     * three
     */
    int   b;
}
` },
  { name: 'a chosen class with the JavaDoc of its members', code: `«/** One. */
class Shop {
    /**   two */
    int   a;
}
»`, to: `
/**
 * One.
 */
class Shop {
    /**
     * two
     */
    int a;
}
` },
  { name: 'a class that is chosen only partly', code: `«/**   One. */
class Shop {
    /**   two */
    int   a;»
    int   b;
}
`, to: `
/**
 * One.
 */
class Shop {
    /**   two */
    int a;
    int   b;
}
` },
  { name: 'a line that begins before it', code: `class Shop {
void sell(int a, int b) {
buy( 1 ) ; // @formatter:off
buy( 2 ) ; // @formatter:on
buy( 3 ) ;
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        buy( 1 ) ; // @formatter:off
buy(2); // @formatter:on
        buy(3);
    }
}
` },
]);

layoutCases('JavaDoc: tabs, snippets, long lines', [
  { name: 'descriptions on a line of their own with tabs', style: { JD_PARAM_DESCRIPTION_ON_NEW_LINE: true, JD_INDENT_ON_CONTINUATION: true, USE_TAB_CHARACTER: true }, code: `class Shop {
/**
* One.
* @param count two
*  three
* @return four
*  five
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
	/**
	 * One.
	 *
	 * @param count
	 * 		two
	 * 		three
	 * @return four
	 * 		five
	 */
	int sell(int count, String name) throws Failure, Closed {
	}
}
` },
  { name: 'further lines of a tag with tabs', style: { JD_INDENT_ON_CONTINUATION: true, USE_TAB_CHARACTER: true }, code: `class Shop {
/**
* One.
* @return four
*  five
* @what six
*  seven
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
	/**
	 * One.
	 *
	 * @return four
	 * 		five
	 * @what six
	 * 		seven
	 */
	int sell(int count, String name) throws Failure, Closed {
	}
}
` },
  { name: 'the attributes of a snippet', code: `class Shop {
/**
* One {@snippet file='a.java'  region="x  = y"} and
* <ul>
* <li>two
* </ul>
* {@snippet class=Tea region=a}
*/
int a;
}
`, to: `
class Shop {
    /**
     * One {@snippet file = 'a.java' region = "x  = y"} and
     * <ul>
     * <li>two
     * </ul>
     * {@snippet class = Tea region = a}
     */
    int a;
}
` },
  { name: 'two blanks where a line is broken', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, isUnstable: true, code: `class Shop {
/**
* Goods by  are  some  milk  the  by  the  by  here  shop  of  some  shop  all  shop  of.
* @return some all  day are  some goods that  by  every and to of goods that.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * Goods by  are  some  milk  the  by  the  by
     *  here  shop  of  some  shop  all  shop
     * of.
     *
     * @return some all  day are  some goods that
     * by  every and to of goods that.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'the same behind three slashes', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/// Goods of  tea and  milk that  are  sold  here  and  there,  on  every  day.
///
/// @return some all  day are  some goods that  by  every and to of goods that.
int sell() {
}
}
`, to: `
class Shop {
    /// Goods of  tea and  milk that  are  sold
    /// here  and  there,  on  every  day.
    ///
    /// @return some all  day are  some goods that
    /// by  every and to of goods that.
    int sell() {
    }
}
` },
  { name: 'tags that hang together are not parted', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `class Shop {
/**
* Goods tea and and {@link Shop#sell}/{@link Shop#buy} {@link Shop#a}{@link Shop#b}, that and the.
*/
int sell(int count, String name) throws Failure, Closed {
}
}
`, to: `
class Shop {
    /**
     * Goods tea and and
     * {@link Shop#sell}/{@link Shop#buy}
     * {@link Shop#a}{@link Shop#b}, that and
     * the.
     */
    int sell(int count, String name) throws Failure, Closed {
    }
}
` },
  { name: 'a member without a class counts as if it were in one', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 50 }, code: `/** Goods of tea and milk that are sold here and there. */
void main() {
}
`, to: `
/**
 * Goods of tea and milk that are sold here
 * and there.
 */
void main() {
}
` },
  { name: 'tabs before the first text of three slashes', code: `class Shop {
///	tea
///	milk
int a;
///  	 two
int b;
}
`, to: `
class Shop {
    ///    tea
    /// 	milk
    int a;
    ///     two
    int b;
}
` },
  { name: 'the members of a class in a block of a class', code: `class Shop {
static {
class Tea {
/** One. */
int a;
}
run = new Runnable() {
/** Two. */
public void run() {
}
};
}
}
`, to: `
class Shop {
    static {
        class Tea {
            /**
             * One.
             */
            int a;
        }
        run = new Runnable() {
            /**
             * Two.
             */
            public void run() {
            }
        };
    }
}
` },
  { name: 'but not in a method or a value', code: `class Shop {
/** One. */
Runnable run = new Runnable() {
/** Two. */
public void run() {
}
};
void sell() {
class Tea {
/** Three. */
int a;
}
}
}
`, to: `
class Shop {
    /**
     * One.
     */
    Runnable run = new Runnable() {
        /** Two. */
        public void run() {
        }
    };

    void sell() {
        class Tea {
            /** Three. */
            int a;
        }
    }
}
` },
  { name: 'tabs around tags when it is switched off', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
/**
 * One	two {@link	Tea	three}.
 * @param	count	four	five
 * @throws	Failure	six
 * @author	Solo	seven
 */
void sell(int count) {
}
}
`, to: `
class Shop {
    /**
     * One	two {@link    Tea    three}.
     * @param    count    four	five
     * @throws Failure    six
     * @author    Solo	seven
     */
    void sell(int count) {
    }
}
` },
]);

layoutCases('Comments in a chain of calls', [
  { name: 'a dot at the end of a line behind a comment', code: `class Shop {
void sell(int a, int b) {
shop.open()
// one
.
sell()
  /* two */ .
close();
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.open()
// one
.
                sell()
                /* two */.
                close();
    }
}
` },
  { name: 'a dot and then a comment at the end of a line', code: `class Shop {
void sell(int a, int b) {
shop.open(). // one
sell(). /* two */
close();
shop.open(
a
). // three
sell();
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.open(). // one
                sell(). /* two */
                close();
        shop.open(
                a
        ). // three
                sell();
    }
}
` },
  { name: 'a comment of several lines', code: `class Shop {
void sell(int a, int b) {
shop.open()
   /* one
    * two */
.sell()
/* three
  four */ .close();
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.open()
                /* one
                 * two */
                .sell()
/* three
  four */.close();
    }
}
` },
  { name: 'a comment before the arguments does not make the others deeper', code: `class Shop {
void sell(int a, int b) {
shop.
   /* one */
add(a).add(this.goods
).add(b);
shop.add
  // two
(a).add(this.goods
).add(b);
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.
                /* one */
                        add(a).add(this.goods
        ).add(b);
        shop.add
                // two
                        (a).add(this.goods
        ).add(b);
    }
}
` },
  { name: 'a comment behind the last name does', code: `class Shop {
void sell(int a, int b) {
shop.add(
a).add
  // one
(b);
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.add(
                        a).add
                // one
                        (b);
    }
}
` },
  { name: 'names below a comment in the first column', code: `class Shop {
void sell(int a, int b) {
shop.add(
a
)
// one
.sell(
b
);
shop.add(
a
).sell
// two
(
b
);
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.add(
                        a
                )
// one
                .sell(
                        b
                );
        shop.add(
                a
        ).sell
// two
        (
                b
        );
    }
}
` },
  { name: 'columns', style: { ALIGN_MULTILINE_CHAINED_METHODS: true }, code: `class Shop {
void sell(int a, int b) {
shop.open()
  // one
.sell() // two
/* three */ .close();
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        shop.open()
            // one
            .sell() // two
/* three */.close();
    }
}
` },
]);

layoutCases('Comments within lists and heads', [
  { name: 'a list whose comment goes over several lines', code: `class Shop {
void sell(int a /* five
* six */, final
int b) {
buy(a /* one
* two */, b
+ c);
for (int i = 0; i < 9 /* three
* four */; i
++) {
}
}
}
`, to: `
class Shop {
    void sell(int a /* five
     * six */, final
              int b) {
        buy(a /* one
         * two */, b
                + c);
        for (int i = 0; i < 9 /* three
         * four */; i
                     ++) {
        }
    }
}
` },
  { name: 'JavaDoc in a list', code: `class Shop {
void sell(/** One
* two. */ int a, /** Three
* four. */ int b,
  /** Five
* six. */ int c) {
try (/** Seven
* eight. */ Tea tea = open()) {
}
}
}
`, to: `
class Shop {
    void sell(/** One
               * two. */int a, /** Three
               * four. */int b,
              /** Five
               * six. */int c) {
        try (/** Seven
              * eight. */Tea tea = open()) {
        }
    }
}
` },
  { name: 'three slashes in a list', code: `class Shop {
void sell(int a, /// one
/// two
int b) {
}
}
`, to: `
class Shop {
    void sell(int a, /// one
              /// two
              int b) {
    }
}
` },
  { name: 'a line comment behind the head of an element', code: `class Shop {
void sell(int a, int b) {
sell(a, // one
// two
b // three
);
}
}
`, to: `
class Shop {
    void sell(int a, int b) {
        sell(a, // one
// two
                b // three
        );
    }
}
` },
  { name: 'between modifiers in a long line', style: { RIGHT_MARGIN: 50 }, code: `class Shop {
public /** One. */ final void sellAllGoodsOfTheShop(int first, int second) {
}
public /* two */ final int allGoodsOfTheShopThatAreOpen = 1;
public final // the third comment is long
int allGoods;
@Deprecated // the fourth comment is long, too
final int more;
}
`, to: `
class Shop {
    public /** One. */ final void sellAllGoodsOfTheShop(int first, int second) {
    }

    public /* two */ final int allGoodsOfTheShopThatAreOpen = 1;
    public final // the third comment is long
    int allGoods;
    @Deprecated // the fourth comment is long, too
    final int more;
}
` },
  { name: 'before the methods of an annotation', code: `@interface Goods {
int a();
/** One. */

// two

public int b();
/** Three. */

/* four */

@Deprecated
int c();

// five

int d();
}
`, to: `
@interface Goods {
    int a();

    /**
     * One.
     */

// two
    public int b();

    /**
     * Three.
     */

    /* four */
    @Deprecated
    int c();

// five

    int d();
}
` },
]);

layoutCases('A chosen range and comments', [
  { name: 'a statement with a class of its own', code: `class Shop {
    void   sell() {
        «run(  new Tea() {
            /** One. */
            int   a;

            /**   Two. */
            void   b() {
                new Tea() {
                    /** Three. */
                    int   c;
                };
            }
        });»
        run( ) ;
    }
}
`, to: `
class Shop {
    void   sell() {
        run(new Tea() {
            /**
             * One.
             */
            int a;

            /**
             * Two.
             */
            void b() {
                new Tea() {
                    /** Three. */
                    int c;
                };
            }
        });
        run( ) ;
    }
}
` },
  { name: 'the method around it', code: `class Shop {
    «void   sell() {
        run(  new Tea() {
            /** One. */
            int   a;
        });
    }»
    int   b;
}
`, to: `
class Shop {
    void sell() {
        run(new Tea() {
            /** One. */
            int a;
        });
    }
    int   b;
}
` },
  { name: 'a method that goes on behind it', code: `class Shop {
    «void   sell() {
        run(  new Tea() {
            /** One. */
            int   a;»
        });
    }
}
`, to: `
class Shop {
    void sell() {
        run(new Tea() {
            /**
             * One.
             */
            int a;
        });
    }
}
` },
  { name: 'a method whose own JavaDoc changes and that goes on behind it', code: `class Shop {
    «/** Zero. */
    void   sell() {
        run(  new Tea() {
            /** One. */
            int   a;»
        });
    }
}
`, to: `
class Shop {
    /**
     * Zero.
     */
    void sell() {
        run(new Tea() {
            /** One. */
            int a;
        });
    }
}
` },
  { name: 'a constant of an enum', code: `enum Size {
    BIG   {
        «/** One. */
        int   a;»
    }, SMALL   {
        /** Two. */
        int   a;
    }
}
`, to: `
enum Size {
    BIG   {
        /**
         * One.
         */
        int a;
    }, SMALL   {
        /** Two. */
        int   a;
    }
}
` },
  { name: 'tabs before the lines of a comment', code: `class Shop {
«	/*-----
	 | tea |
	 -----*/
	int	a;»
	int	b;
}
`, to: `
class Shop {
    /*-----
     | tea |
     -----*/
    int a;
	int	b;
}
` },
  { name: 'the same with tabs in the settings', style: { USE_TAB_CHARACTER: true }, code: `class Shop {
«    /*-----
     | tea |
     -----*/
    int   a;»
}
`, to: `
class Shop {
	/*-----
	 | tea |
	 -----*/
	int a;
}
` },
  { name: 'tabs behind tags', code: `class Shop {
	/**
	 *	One «two.
	 *	@param	a	three
	 *	@author	Solo	four
	 */
	void» sell(int a) {
	}
}
`, to: `
class Shop {
	/**
	 *	One two.
     *    @param    a    three
     *    @author    Solo	four
     */
    void sell(int a) {
	}
}
` },
  { name: 'only the tabs that it touches', code: `class Shop {
    /**
     * One.
     * @param	a«	»three
     */
    void sell(int a) {
    }
}
`, to: `
class Shop {
    /**
     * One.
     * @param	a    three
     */
    void sell(int a) {
    }
}
` },
  { name: 'a long line keeps its break when lines behind it stand otherwise', style: { RIGHT_MARGIN: 113 }, code: `interface Shop {
«    record Tea(String name, // one
               java.util.List<String> goods, /* two */ java.util.Map<String, String> all) implements Shop, Goods {
»    }

    default void sell() {
        switch (a) {
                    case B -> {
                    }
                }
    }
}
`, to: `
interface Shop {
    record Tea(String name, // one
               java.util.List<String> goods, /* two */
               java.util.Map<String, String> all) implements Shop, Goods {
    }

    default void sell() {
        switch (a) {
                    case B -> {
                    }
                }
    }
}
` },
]);

layoutCases('blanks of other letters, and the blanks of empty lines', [
  { name: 'blanks as wide as a letter indent a paragraph and end a word', code: `/**
 *　차를 고른다.
 *　　두 번째   줄　
 *
 * @since　
 */
class Shop {
    /**
     * 차를 따른다.　
     * @param tea　차　이름
     */
    void pour(int tea) {
    }
    ///　한 줄　
    int size;
}
`, to: `
/**
 * 차를 고른다.
 * 　　두 번째   줄
 *
 * @since
 */
class Shop {
    /**
     * 차를 따른다.
     *
     * @param tea 차　이름
     */
    void pour(int tea) {
    }

    /// 　한 줄
    int size;
}
` },
  { name: 'blanks as wide as a letter where the text is wrapped', style: { WRAP_COMMENTS: true, RIGHT_MARGIN: 40 }, code: `/**
 * 　가나다　라마바　사아자　차카타　파하 가나다　라마바　사아자
 */
class Shop {
}
`, to: `
/**
 * 가나다　라마바　사아자　차카타　파하 가나다　라마바　사아자
 */
class Shop {
}
` },
  { name: 'without stars, empty lines keep their depth', style: { JD_LEADING_ASTERISKS_ARE_ENABLED: false, KEEP_INDENTS_ON_EMPTY_LINES: true }, code: `class Shop {
  /**
   * Sells tea.
   *
   * Also milk.
   * @since 6
   */
  int size;
}
`, to: `
class Shop {
    /**
     Sells tea.
     <p>
     Also milk.
     
     @since 6
     */
    int size;
}
` },
  { name: 'empty lines of comments with and without stars keep their depth', style: { KEEP_INDENTS_ON_EMPTY_LINES: true, ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
  /**
   Sells tea.

   Also milk.
   */
  int size;
  /*
   * one

   * two
   */
  int cup;
  /*
    one

    two
   */
  int pot;
}
`, to: `
class Shop {
    /**
     Sells tea.
     
     Also milk.
     */
    int size;
    /*
     * one
     
     * two
     */
    int cup;
    /*
      one

      two
     */
    int pot;
}
` },
  { name: 'without stars in a class whose members stand at its front', style: { JD_LEADING_ASTERISKS_ARE_ENABLED: false, DO_NOT_INDENT_TOP_LEVEL_CLASS_MEMBERS: true, WRAP_COMMENTS: true, RIGHT_MARGIN: 40 }, code: `class Shop {
  /**
   * Sells tea and milk and other goods to all who come.
   * @since 6
   */
  int size;
  class Till {
  /**
   * Holds the money for tea and milk and other goods.
   * @since 7
   */
  int size;
  }
}
`, to: `
class Shop {
/**
 Sells tea and milk and other goods to
 all who come.

 @since 6 */
int size;

class Till {
    /**
     Holds the money for tea and milk and
     other goods.

     @since 7
     */
    int size;
}
}
` },
  { name: 'a line with nothing but such a blank ends no paragraph, and goes in front of the text and behind it', isUnstable: true, code: `class Shop {
    /**
     *　
     *
     * 차를 고른다.
     *　
     * 잔을 고른다.
     * 　
     *
     * 값을 낸다.
     *
     *　
     *
     * @param tea 차
     *　
     */
    void pour(int tea) {
    }

    /**
     * 차를 따른다.
     *　
     */
    int cups;
}
`, to: `
class Shop {
    /**
     * 차를 고른다.
     *
     * 잔을 고른다.
     *
     * <p>
     * 값을 낸다.
     *
     * @param tea 차
     *
     */
    void pour(int tea) {
    }

    /**
     * 차를 따른다.
     *
     */
    int cups;
}
` },
  { name: 'such a blank goes at the end of a line with a star alone', style: { ENABLE_JAVADOC_FORMATTING: false }, code: `class Shop {
    /**
     *　
     * 차를 고른다.
     * 　
     */
    int tea;
}
`, to: `
class Shop {
    /**
     *
     * 차를 고른다.
     *
     */
    int tea;
}
` },
]);
