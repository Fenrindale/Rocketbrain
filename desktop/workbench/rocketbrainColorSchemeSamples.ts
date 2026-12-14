// BEGIN ROCKETBRAIN COLOR SCHEME SAMPLES
// The preview texts under the attribute lists of Editor > Color Scheme. They are Rocketbrain's own samples, not the originals'.
// {{path::text}} is a piece of text drawn with the attribute of that path on the same page; a click on it selects the attribute.
// Pages without a text here have no preview in the originals either (Debugger, Diagrams, Images, Next Edit Suggestions, By Scope).
export const colorSchemeSamples: Record<string, string> = {
	'General': String.raw`{{Code > TODO defaults::// TODO: check the order totals}}
Guide: {{Hyperlinks > Unfollowed::https://example.org/guide}}  Visited: {{Hyperlinks > Followed::https://example.org/start}}
Code link: {{Hyperlinks > Reference::OrderService}}  Plain address: {{Hyperlinks > Inactive::https://example.org}}

{{Search Results > Search result (write access)::total}} = "{{Search Results > Text search result::sum}} and {{Search Results > Text search result::sum}}"
print {{Search Results > Search result::total}}
{{Code > Identifier under caret (write)::count}} = {{Code > Identifier under caret::count}} + 1
pair {{Code > Matched brace::(}} 1, 2 {{Code > Matched brace::)}}   alone {{Code > Unmatched brace::)}}
{{Text > Folded text::/* four lines folded */}}  {{Text > Deleted text::removed words}}
{{Editor > Selection background::selected words}}  {{Live Templates > Active Segment::name}} {{Live Templates > Inactive Segment::value}} {{Live Templates > Template Variable::$VAR$}}
{{Code > Injected language fragment::SELECT 1}}
Plain {{Text > Default text::text}}`,
	'Language Defaults': String.raw`{{Comments > Line comment::// one line}}
{{Comments > Block comment::/* a block */}}
{{Comments > Doc comment > Text::/** Adds two numbers. See}} {{Comments > Doc comment > Markup::<b>}}{{Comments > Doc comment > Text::notes}}{{Comments > Doc comment > Markup::</b>}}
{{Comments > Doc comment > Text:: * }}{{Comments > Doc comment > Tag::@param}} {{Comments > Doc comment > Tag value::left}} {{Comments > Doc comment > Text::the first number */}}
{{Metadata::@Checked}}
{{Keyword::class}} {{Classes > Class name::Adder}} {{Keyword::implements}} {{Classes > Interface name::Counter}} {{Braces and Operators > Braces::{}}
    {{Classes > Static field::shared}} {{Braces and Operators > Operation sign::=}} {{Number::42}}{{Braces and Operators > Semicolon::;}}
    {{Classes > Instance field::name}} {{Braces and Operators > Operation sign::=}} {{String > String text::"first}}{{String > Escape sequence > Valid::\n}}{{String > Escape sequence > Invalid::\q}}{{String > String text::"}}{{Braces and Operators > Semicolon::;}}
    {{Identifiers > Function declaration::add}}{{Braces and Operators > Parentheses::(}}{{Identifiers > Parameter::left}}{{Braces and Operators > Comma::,}} {{Identifiers > Reassigned parameter::right}}{{Braces and Operators > Parentheses::)}} {{Braces and Operators > Braces::{}}
        {{Identifiers > Local variable::sum}} {{Braces and Operators > Operation sign::=}} {{Identifiers > Function call::plus}}{{Braces and Operators > Parentheses::(}}{{Identifiers > Constant::ZERO}}{{Braces and Operators > Parentheses::)}}{{Braces and Operators > Dot::.}}{{Classes > Instance method::next}}{{Braces and Operators > Parentheses::()}}{{Braces and Operators > Semicolon::;}}
        {{Identifiers > Global variable::items}}{{Braces and Operators > Brackets::[}}{{Number::0}}{{Braces and Operators > Brackets::]}} {{Classes > Static method::round}}{{Braces and Operators > Parentheses::(}}{{Inline hints > Parameters > Default::value:}} {{Identifiers > Predefined symbol::PI}}{{Braces and Operators > Parentheses::)}}{{Braces and Operators > Semicolon::;}}
        {{Identifiers > Label::again:}} {{Keyword::return}} {{Identifiers > Reassigned local variable::sum}}{{Braces and Operators > Semicolon::;}}
    {{Braces and Operators > Braces::}}}
{{Braces and Operators > Braces::}}}
{{Markup > Tag::<page }}{{Markup > Attribute::title}}{{Markup > Tag::=}}{{String > String text::"Start"}}{{Markup > Tag::>}}{{Markup > Entity::&amp;}}{{Markup > Tag::</page>}}
{{Template language::{% each %}}} {{Bad character::#?}}`,
	'Console Colors': String.raw`{{Console > System output::> build started}}
{{Console > Standard output::Compiling 12 files}}
{{Console > User input::yes}}
{{Console > Error output::A file could not be read}}

{{Log console > Verbose::Verbose line}}
{{Log console > Debug::Debug line}}
{{Log console > Info::Info line}}
{{Log console > Warning::Warning line}}
{{Log console > Error::Error line}}

{{ANSI colors > Black:: black }}{{ANSI colors > Red:: red }}{{ANSI colors > Green:: green }}{{ANSI colors > Yellow:: yellow }}
{{ANSI colors > Blue:: blue }}{{ANSI colors > Magenta:: magenta }}{{ANSI colors > Cyan:: cyan }}{{ANSI colors > White (Gray):: white }}
{{ANSI colors > Bright Black:: black }}{{ANSI colors > Bright Red:: red }}{{ANSI colors > Bright Green:: green }}{{ANSI colors > Bright Yellow:: yellow }}
{{ANSI colors > Bright Blue:: blue }}{{ANSI colors > Bright Magenta:: magenta }}{{ANSI colors > Bright Cyan:: cyan }}{{ANSI colors > Bright White:: white }}`,
	'JVM Logging': String.raw`{{Classes > Class name::org.example.Orders}}

log.info("{{Log string > Placeholder::{}}} of {{Log string > Placeholder::{}}} sent", sent, total)`,
	'User-Defined File Types': String.raw`{{Line comment::# one line}}
{{Block comment::/* a block */}}
{{Keyword1::open}} {{Keyword2::with}} {{Keyword3::each}} {{Keyword4::close}}
size = {{Number::120}}
title = {{String::"first}}{{Valid string escape::\t}}{{Invalid string escape::\q}}{{String::"}}`,
	'Java': String.raw`{{Comments > Block comment::/* Orders of one day */}}
{{Keyword::import}} java.util.List{{Braces and Operators > Semicolon::;}}
{{Comments > JavaDoc > Text::/** Adds up orders.}} {{Comments > JavaDoc > Markup::<code>}}{{Comments > JavaDoc > Text::int}}{{Comments > JavaDoc > Markup::</code>}}
{{Comments > JavaDoc > Text:: * }}{{Comments > JavaDoc > Tag::@param}} {{Comments > JavaDoc > Tag value::rate}} {{Comments > JavaDoc > Text::the tax rate */}}
{{Annotations > Annotation name::@Stored}}{{Braces and Operators > Parentheses::(}}{{Annotations > Annotation attribute name::name}} = {{String > String text::"orders"}}{{Braces and Operators > Parentheses::)}}
{{Keyword::public class}} {{Classes and Interfaces > Class::Orders}}<{{Parameters > Type parameter::T}}> {{Keyword::implements}} {{Classes and Interfaces > Interface::Counted}} {{Braces and Operators > Braces::{}}
    {{Keyword::static final int}} {{Class Fields > Constant (static final field)::LIMIT}} {{Braces and Operators > Operator sign::=}} {{Number::500}}{{Braces and Operators > Semicolon::;}}
    {{Keyword::static}} {{Classes and Interfaces > Enum::Level}} {{Class Fields > Static field::level}}{{Braces and Operators > Semicolon::;}}
    {{Keyword::private}} {{Classes and Interfaces > Abstract class::Store}} {{Class Fields > Instance field::store}}{{Braces and Operators > Semicolon::;}}
    {{Methods > Constructor declaration::Orders}}{{Braces and Operators > Parentheses::()}} {{Braces and Operators > Braces::{ }}}
    {{Keyword::long}} {{Methods > Method declaration::sum}}{{Braces and Operators > Parentheses::(}}{{Keyword::double}} {{Parameters > Parameter::rate}}{{Braces and Operators > Comma::,}} {{Keyword::int}} {{Parameters > Reassigned parameter::from}}{{Braces and Operators > Parentheses::)}} {{Braces and Operators > Braces::{}}
        {{Keyword::int}} {{Variables > Local variable::first}} = {{Number::0}}{{Braces and Operators > Semicolon::;}} {{Comments > Line comment::// start here}}
        {{Keyword::int}} {{Variables > Reassigned local variable::next}} = {{Class Fields > Instance field::store}}{{Braces and Operators > Dot::.}}{{Methods > Method call::size}}{{Braces and Operators > Parentheses::()}}{{Braces and Operators > Semicolon::;}}
        {{Keyword::var}} {{Variables > Local variable::list}} = {{Keyword::new}} {{Methods > Constructor call::Basket}}{{Braces and Operators > Parentheses::()}}{{Braces and Operators > Semicolon::;}}
        {{Class Fields > Instance field::names}}{{Braces and Operators > Brackets::[}}{{Number::1}}{{Braces and Operators > Brackets::]}} = {{String > String text::"tea}}{{String > Escape Sequence > Valid::\t}}{{String > Escape Sequence > Invalid::\q}}{{String > String text::"}}{{Braces and Operators > Semicolon::;}}
        {{Classes and Interfaces > Class::Math}}{{Braces and Operators > Dot::.}}{{Methods > Static method::round}}{{Braces and Operators > Parentheses::(}}{{Parameters > Parameter::rate}}{{Braces and Operators > Parentheses::)}}{{Braces and Operators > Semicolon::;}}
        {{Errors and Warnings > Unknown symbol::missing}}{{Braces and Operators > Semicolon::;}} {{Errors and Warnings > Deprecated symbol::oldCount}}() {{Errors and Warnings > Warning::first}} {{Errors and Warnings > Error::"text"}} {{Errors and Warnings > Typo::nuber}}
        {{Keyword::return}} {{Errors and Warnings > Unused code::unused}} {{Errors and Warnings > Weak Warning::next}}{{Braces and Operators > Semicolon::;}}
    {{Braces and Operators > Braces::}}}
{{Braces and Operators > Braces::}}}`,
	'CSS': String.raw`{{Comment::/* The order list */}}
{{At-keyword::@import}} {{URL::url(}}{{String::"base.css"}}{{URL::)}}{{Semicolon::;}}
{{Tag name::table}}{{Class name::.orders}}{{Pseudo selector:::hover}}{{Comma::,}} {{Id selector::#total}} {{Braces::{}}
    {{Property name::width}}{{Colon:::}} {{Number::80}}{{Unit::%}}{{Semicolon::;}}
    {{Property name::color}}{{Colon:::}} {{Hex color::#3a7}}{{Semicolon::;}}
    {{Property name::display}}{{Colon:::}} {{Property value::block}} {{Important::!important}}{{Semicolon::;}}
    {{Property name::height}}{{Colon:::}} {{Function::calc}}{{Parenthesis::(}}{{Number::2}}{{Unit::em}} {{Operation sign::+}} {{Number::1}}{{Unit::px}}{{Parenthesis::)}}{{Semicolon::;}}
    {{Property name::unicode-range}}{{Colon:::}} {{Unicode range::U+0030-0039}}{{Semicolon::;}}
    {{Ampersand selector::&}}{{Brackets::[}}{{Attribute name::open}}{{Brackets::]}} {{Braces::{ }}} {{Bad character::?}}
{{Braces::}}}`,
	'Data Editor and Viewer': String.raw`{{Data Grid > Null data::<null>}}
{{Data Grid > Image data::120x80 PNG picture}}
{{Data Grid > Error data::<could not be read>}}`,
	'Dockerfile': String.raw`{{Comments::# the order service}}
{{Keyword::FROM}} eclipse-temurin:{{Number::25}}
{{Keyword::ENV}} {{Variable::PORT}}={{Number::8080}}
{{Keyword::COPY}} build/app.jar /srv/app{{Dot::.}}jar
{{Keyword::CMD}} {{Brackets::[}}{{String::"java"}}{{Comma::,}} {{String::"-jar"}}{{Comma::,}} {{String::"/srv/app.jar"}}{{Brackets::]}}`,
	'EditorConfig': String.raw`{{Comment::# every file}}
{{Property key::root}} {{Separator::=}} {{Property value::true}}

{{Bracket::[}}{{Special symbol::*}}{{Pattern::.}}{{Brace::{}}{{Pattern::java}}{{Comma::,}}{{Pattern::kt}}{{Brace::}}}{{Bracket::]}}
{{Property key::indent_size}} {{Separator::=}} {{Property value::4}}
{{Qualified key part::ij}}_{{Identifier::java}}_{{Property key::wrap}} {{Separator::=}} {{Property value::off}}
{{Pattern::name}}{{Valid char escape::\*}}{{Invalid char escape::\q}}`,
	'Gradle Declarative Configuration': String.raw`{{Comments::// the application}}
{{Block comments::/* one module */}}
application {
    version = {{Number::3}}
    title = {{String > String text::"orders}}{{Valid Escape String::\n}}{{Invalid Escape String::\q}}{{String > String text::"}}
    signed = {{Boolean::true}}
    owner = {{Null::null}}
}`,
	'Groovy': String.raw`{{Comments > Groovydoc > Text::/** Adds up orders.}} {{Comments > Groovydoc > Tag::@return}} {{Comments > Groovydoc > Text::the sum */}}
{{Annotations > Annotation name::@Stored}}({{Annotations > Annotation attribute name::name}} = {{Strings > String::'orders'}})
{{Keyword::class}} {{Classes and Interfaces > Class::Orders}} {{Keyword::implements}} {{Classes and Interfaces > Interface::Counted}} {{Braces and Operators > Braces::{}}
    {{Keyword::static}} {{Fields > Static field::limit}} {{Braces and Operators > Operator sign::=}} {{Number::500}}
    {{Fields > Instance field::title}} {{Braces and Operators > Operator sign::=}} {{Strings > GString::"day $date}}{{Strings > Valid string escape::\n}}{{Strings > Invalid string escape::\q}}{{Strings > GString::"}}
    {{Keyword::def}} {{Methods > Method declaration::sum}}{{Braces and Operators > Parentheses::(}}{{Variables and Parameters > Parameter::rate}}{{Braces and Operators > Parentheses::)}} {{Braces and Operators > Braces::{}}
        {{Keyword::def}} {{Variables and Parameters > Local variable::first}} = {{Braces and Operators > Brackets::[}}{{Map key/Named argument::size}}: {{Number::2}}{{Braces and Operators > Brackets::]}} {{Comments > Line comment::// start here}}
        items.{{Methods > Instance method call::each}} {{Braces and Operators > Closure expression braces and arrow::{}} it {{Braces and Operators > Closure expression braces and arrow::->}} {{References > Unresolved reference::missing}} {{Braces and Operators > Closure expression braces and arrow::}}}
        {{Classes and Interfaces > Class::Math}}.{{Methods > Static method call::round}}({{Variables and Parameters > Reassigned parameter::rate}})
    {{Braces and Operators > Braces::}}}
{{Braces and Operators > Braces::}}} {{Comments > Block comment::/* end */}}`,
	'HTML': String.raw`{{Comment::<!-- The order list -->}}
{{Tag::<}}{{Tag name::table}} {{Attribute name::class}}{{Tag::=}}{{Attribute value::"orders"}}{{Tag::>}}
    {{Tag::<}}{{Tag name::tr}}{{Tag::>}}{{HTML code::Tea}} {{Entity reference::&amp;}} {{HTML code::milk}}{{Tag::</}}{{Tag name::tr}}{{Tag::>}}
    {{Tag::<}}{{Custom Tag Name::order-total}}{{Tag::>}}{{HTML code::12}}{{Tag::</}}{{Custom Tag Name::order-total}}{{Tag::>}}
{{Tag::</}}{{Tag name::table}}{{Tag::>}}`,
	'HTTP Request': String.raw`{{Requests Separator::###}} {{Request Name::Send one order}}
{{Comment::# the test shop}}
{{In-Place Variable > Variable begin::@}}{{In-Place Variable > Variable name::shop}} = {{In-Place Variable > Variable value::example.org}}
{{Method Type::POST}} https://{{Variable Braces::{{}}{{Environment Variable::shop}}{{Variable Braces::}}}}:{{Request Port::8080}}/orders?{{Request Parameter Name::day}}={{Request Parameter Value::1}} {{HTTP protocol::HTTP/1.1}}
{{Header Field Key::Content-Type}}: {{Header Field Value::application/json}}

{{Request Body::{ "item": "tea", "count": 2 }}}
{{Input File Sign::<}} {{Input File Path::./order.json}}
{{Response History Sign::<>}} {{Response History Path::2026-12-01.200.json}}`,
	'JavaScript': String.raw`{{Comments > Block comment::/* Orders of one day */}}
{{Keyword::import}} {{Braces and Operators > Braces::{}} {{Identifiers > Exported function::load}} {{Braces and Operators > Braces::}}} {{Keyword::from}} {{String > String text::"./store"}}{{Braces and Operators > Semicolon::;}}
{{Comments > JSDoc > Text::/** Adds up orders.}} {{Comments > JSDoc > Tag::@param}} {{Comments > JSDoc > Type::{number}}} {{Comments > JSDoc > Tag namepath::rate}} {{Comments > JSDoc > Text::*/}}
{{Decorator::@stored}}
{{Keyword::class}} {{Classes > Class name::Orders}} {{Braces and Operators > Braces::{}}
  {{Keyword::static}} {{Classes > Static property::limit}} {{Braces and Operators > Operation::=}} {{Number::500}}{{Braces and Operators > Semicolon::;}}
  {{Object > Method::sum}}{{Braces and Operators > Parenthesis::(}}{{Identifiers > Parameter::rate}}{{Braces and Operators > Comma::,}} {{Identifiers > Parameter::from}}{{Braces and Operators > Parenthesis::)}} {{Braces and Operators > Braces::{}}
    {{Keyword::const}} {{Identifiers > Local variable::first}} = {{Keyword::this}}{{Braces and Operators > Dot::.}}{{Object > Property::items}}{{Braces and Operators > Brackets::[}}{{Number::0}}{{Braces and Operators > Brackets::]}}{{Braces and Operators > Semicolon::;}} {{Comments > Line comment::// start here}}
    {{Keyword::const}} {{Identifiers > Local function::twice}} = {{Identifiers > Parameter::n}} {{Braces and Operators > Arrow function::=>}} {{Identifiers > Parameter::n}} {{Braces and Operators > Operation::*}} {{Number::2}}{{Braces and Operators > Semicolon::;}}
    {{Identifiers > Global variable::console}}.{{Object > Method::log}}({{String > String text::"tea}}{{String > Escape Sequence > Valid::\t}}{{String > Escape Sequence > Invalid::\q}}{{String > String text::"}}, {{Regular expression::/\d+/g}})
  {{Braces and Operators > Braces::}}}
{{Braces and Operators > Braces::}}}`,
	'JPA/Hibernate QL': String.raw`{{Keyword::SELECT}} {{Identification variable::o}}{{Dot::.}}{{Attribute::title}}{{Comma::,}} {{Function::COUNT}}{{Parenthesis::(}}{{Identification variable::i}}{{Parenthesis::)}}
{{Keyword::FROM}} {{Entity::Order}} {{Identification variable::o}} {{Keyword::JOIN}} {{Identification variable::o}}{{Dot::.}}{{Attribute::items}} {{Identification variable::i}}
{{Keyword::WHERE}} {{Identification variable::o}}{{Dot::.}}{{Attribute::day}} {{Operator sign::>}} {{Date and time::{d '2026-12-01'}}}
  {{Keyword::AND}} {{Identification variable::o}}{{Dot::.}}{{Attribute::count}} {{Operator sign::=}} {{Number::2}} {{Keyword::AND}} {{Identification variable::o}}{{Dot::.}}{{Attribute::title}} {{Operator sign::=}} {{String::'tea'}} {{Keyword::OR}} {{Parameter:::name}} {{Bad token::?#}}`,
	'JSON': String.raw`{{Braces::{}}
  {{Line comment::// one order}}
  {{Property key::"item"}}{{Colon:::}} {{String::"tea}}{{Valid escape sequence::\n}}{{Invalid escape sequence::\q}}{{String::"}}{{Comma::,}}
  {{Property key::"count"}}{{Colon:::}} {{Number::2}}{{Comma::,}} {{Block comment::/* boxes */}}
  {{Property key::"tags"}}{{Colon:::}} {{Brackets::[}}{{Keyword::true}}{{Comma::,}} {{Keyword::null}}{{Brackets::]}}{{Comma::,}}
  {{Property key::"shop"}}{{Colon:::}} {{Parameter::$SHOP$}}
{{Braces::}}}`,
	'JSONPath': String.raw`{{Context variable::$}}{{Braces and Operators > Dot::.}}{{Identifier::orders}}{{Braces and Operators > Brackets::[}}{{Number::0}}{{Braces and Operators > Colon:::}}{{Number::5}}{{Braces and Operators > Brackets::]}}
{{Context variable::$}}{{Braces and Operators > Dot::.}}{{Identifier::orders}}{{Braces and Operators > Brackets::[}}?{{Braces and Operators > Parentheses::(}}{{Context variable::@}}{{Braces and Operators > Dot::.}}{{Identifier::count}} {{Braces and Operators > Operation sign::>}} {{Number::2}} {{Braces and Operators > Operation sign::&&}} {{Context variable::@}}{{Braces and Operators > Dot::.}}{{Identifier::item}} {{Keyword::in}} {{Braces and Operators > Braces::{}}{{String::'tea'}}{{Braces and Operators > Comma::,}} {{Boolean::true}}{{Braces and Operators > Braces::}}}{{Braces and Operators > Parentheses::)}}{{Braces and Operators > Brackets::]}}
{{Context variable::$}}{{Braces and Operators > Dot::.}}{{Identifier::orders}}{{Braces and Operators > Dot::.}}{{Function call::length}}{{Braces and Operators > Parentheses::()}}`,
	'Kotlin': String.raw`{{Comments > KDoc > KDoc comment::/** Adds up orders. See}} {{Comments > KDoc > Link in KDoc tag::[Store]}} {{Comments > KDoc > KDoc tag::@param}} {{Comments > KDoc > KDoc comment::T the item */}}
{{Annotation > Annotation name::@Stored}}{{Braces and Operators > Parentheses::(}}{{Annotation > Annotation attribute name::name}} {{Braces and Operators > Operator sign::=}} {{String > String text::"orders"}}{{Braces and Operators > Parentheses::)}}
{{Keywords > Modifier::data}} {{Keywords > Keyword::class}} {{Classes and Interfaces > Data class::Order}}<{{Parameters > Type parameter::T}}>{{Braces and Operators > Parentheses::(}}{{Keywords > 'val'::val}} {{Properties and Variables > Instance property::item}}{{Braces and Operators > Colon:::}} {{Parameters > Type parameter::T}}{{Braces and Operators > Type nullability marker::?}}{{Braces and Operators > Parentheses::)}} {{Braces and Operators > Colon:::}} {{Classes and Interfaces > Interface::Counted}} {{Braces and Operators > Braces::{}}
    {{Keywords > Keyword::fun}} {{Functions > Function declaration::sum}}{{Braces and Operators > Parentheses::(}}{{Parameters > Parameter::rate}}{{Braces and Operators > Colon:::}} {{Classes and Interfaces > Class::Int}}{{Braces and Operators > Parentheses::)}} {{Braces and Operators > Braces::{}}
        {{Keywords > 'var'::var}} {{Properties and Variables > Var (mutable variable, parameter or property)::next}} = {{Number::0}} {{Comments > Line comment::// start here}}
        list{{Braces and Operators > Dot::.}}{{Functions > Extension function call::forEach}} {{Braces and Operators > Lambda expression braces and arrow::{}} {{Parameters > Lambda expression default parameter::it}}{{Braces and Operators > Safe access dot::?.}}{{Functions > Function call::add}}() {{Braces and Operators > Lambda expression braces and arrow::}}}
        {{Functions > Package-level function call::println}}{{Braces and Operators > Parentheses::(}}{{String > String text::"tea }}{{String > Escape in string and template braces::${'$'}{}}next{{String > Escape in string and template braces::}}}{{String > Escape Sequence > Invalid::\q}}{{String > String text::"}}{{Braces and Operators > Comma::,}} {{Arguments > Named argument::end =}} {{Properties and Variables > Package-level property::line}}{{Braces and Operators > Non-null assertion::!!}}{{Braces and Operators > Parentheses::)}}
        {{Keywords > Keyword::return}}{{Label::@sum}} {{Classes and Interfaces > Object::Store}}{{Braces and Operators > Dot::.}}{{Properties and Variables > Extension property::size}}
    {{Braces and Operators > Braces::}}}
{{Braces and Operators > Braces::}}} {{Comments > Block comment::/* end */}}`,
	'Lombok Config': String.raw`{{Comment::# for every package}}
{{Key::lombok.accessors.chain}} {{Separator::=}} {{Value::true}}
{{Clear::clear}} {{Key::lombok.log.fieldName}}`,
	'Markdown': String.raw`{{Header > Header marker::#}} {{Header > 1st level header::Orders}}
{{Header > Header marker::##}} {{Header > 2nd level header::Of one day}}
{{Header > Header marker::###}} {{Header > 3rd level header::Morning}}
{{Text::Text with}} {{Style > Bold marker::**}}{{Style > Bold text::bold}}{{Style > Bold marker::**}}{{Text::,}} {{Style > Italic marker::_}}{{Style > Italic text::italic}}{{Style > Italic marker::_}}{{Text::,}} {{Style > Strikethrough::~~struck~~}} {{Text::and}} {{Code > Code span marker::${'`'}}}{{Code > Code span::code}}{{Code > Code span marker::${'`'}}}

{{Lists > List marker::-}} {{Lists > List item::tea}}
{{Lists > List marker::-}} {{Links > Link text::[milk]}}{{Links > Link destination::(https://example.org}} {{Links > Link title::"shop"}}{{Links > Link destination::)}}

{{Blockquote > Blockquote marker::>}} {{Blockquote > Blockquote::A note from the shop}}

{{Horizontal rule::---}}

Item {{Table separator::|}} Count
{{Table separator::-----|-----}}

{{Code > Code fence::${'```'}java}}
{{Code > Code fence::int count = 2;}}
{{Code > Code fence::${'```'}}}
{{Links > Link label::[shop]}}: {{Links > Link destination::https://example.org}}
{{Links > Auto link::<https://example.org>}} {{HTML > Inline HTML::<br>}}`,
	'Mermaid': String.raw`{{Frontmatter delimiter::---}}
title: {{Title value::Orders}}
{{Frontmatter delimiter::---}}
{{Diagram name::flowchart}} {{Constant::LR}}
    {{Comment::%% from the shop}}
    {{Identifier::shop}}[{{String::Shop}}] {{Arrow::-->}} {{Identifier::store}}
    {{Keyword::subgraph}} {{Identifier::day}}
    {{Keyword::end}}
    {{Identifier::List}}{{Generic type::~Order~}} {{Operator:::}} {{Note::one day}}`,
	'Properties': String.raw`{{Comment::# the order service}}
{{Property key::shop.title}}{{Key/value separator::=}}{{Property value::Orders}}{{Valid string escape::\n}}
{{Property key::shop.mark}}{{Key/value separator::=}}{{Invalid unicode code points::\q}}`,
	'RegExp': String.raw`{{Quote escape::\Q}}{{Plain character::day}}{{Quote escape::\E}}{{Operator character::^}}{{Plain character::order}}{{Character class::\d}}{{Quantifier::+}}{{Dot::.}}
{{Parenthesis::(?<}}{{Name::item}}{{Parenthesis::>}}{{Bracket::[}}{{Plain character::a}}{{Operator character::-}}{{Plain character::z}}{{Bracket::]}}{{Brace::{}}{{Quantifier::2}}{{Comma::,}}{{Quantifier::5}}{{Brace::}}}{{Parenthesis::)}}{{Operator character::|}}{{Escaped character::\t}}{{Redundant escape sequence::\-}}{{Invalid escape sequence::\q}}
{{Inline option::(?i)}}{{Comment::(?#letters)}}{{Matched groups::tea}}{{Bad character::*}}`,
	'Shell Script': String.raw`{{Shebang comment::#!/bin/sh}}
{{Line comment::# counts the orders}}
{{Function declaration::count}}{{Braces > Parentheses::()}} {{Braces > curly brackets::{}}
  {{Keyword::if}} {{Braces > square brackets::[}} {{Variables > variable usage::$1}} {{Conditional operators::-gt}} {{Number::0}} {{Braces > square brackets::]}}{{Keyword::; then}}
    {{Variables > variable declaration::total}}={{Backquotes::${'`'}}}{{Commands > subshell command::wc -l}}{{Backquotes::${'`'}}}
    {{Commands > generic command::echo}} {{String::"sum: }}{{Variables > composed variable::${'$'}{total}}}{{String::"}} {{Redirection::>}} {{Raw string::'out.txt'}}
  {{Keyword::fi}}
{{Braces > curly brackets::}}}
{{Commands > generic command::cat}} {{Here documents start::<<END}}
{{Here documents::two lines}}
{{Here documents end::END}}`,
	'TOML': String.raw`{{Comments::# the order service}}
[{{Keys::shop}}]
{{Keys::title}} = {{String > String text::"Orders}}{{String > Escape sequence > Valid::\n}}{{String > Escape sequence > Invalid::\q}}{{String > String text::"}}
{{Keys::limit}} = {{Number::500}}
{{Keys::open}} = {{Boolean::true}}
{{Keys::since}} = {{Date::2026-12-01}}`,
	'TypeScript': String.raw`{{Comments > Documentation > Text::/** Adds up orders.}} {{Comments > Documentation > Tag::@param}} {{Comments > Documentation > Value::rate}} {{Comments > Documentation > Text::the tax rate */}}
{{Keyword::import}} {{Braces and Operators > Braces::{}} {{Identifiers > Exported function::load}} {{Braces and Operators > Braces::}}} {{Keyword::from}} {{String > String text::"./store"}}{{Braces and Operators > Semicolon::;}}
{{Keyword::namespace}} {{Module name::Shop}} {{Braces and Operators > Braces::{ }}}
{{Keyword::type}} {{Types > Type alias::Rate}} = {{Types > Primitive type::number}}{{Braces and Operators > Semicolon::;}}
{{Keyword::enum}} {{Enum > Enum name::Level}} {{Braces and Operators > Braces::{}} {{Enum > Member::Low}}{{Braces and Operators > Comma::,}} {{Enum > Member::High}} {{Braces and Operators > Braces::}}}
{{Keyword::interface}} {{Interface::Counted}} {{Braces and Operators > Braces::{}} {{Object > Property::count}}: {{Types > Primitive type::number}} {{Braces and Operators > Braces::}}}
{{Decorator::@stored}}
{{Keyword::class}} {{Classes > Class name::Orders}}<{{Types > Type parameter::T}}> {{Keyword::implements}} {{Interface::Counted}} {{Braces and Operators > Braces::{}}
  {{Keyword::static}} {{Classes > Static property::limit}} {{Braces and Operators > Operation::=}} {{Number::500}}{{Braces and Operators > Semicolon::;}}
  {{Object > Method::sum}}{{Braces and Operators > Parenthesis::(}}{{Identifiers > Parameter::rate}}: {{Types > Type alias::Rate}}{{Braces and Operators > Parenthesis::)}} {{Braces and Operators > Braces::{}}
    {{Keyword::const}} {{Identifiers > Local variable::first}} = {{Keyword::this}}{{Braces and Operators > Dot::.}}{{Object > Property::items}}{{Braces and Operators > Brackets::[}}{{Number::0}}{{Braces and Operators > Brackets::]}}{{Braces and Operators > Semicolon::;}} {{Comments > Line comment::// start here}}
    {{Keyword::const}} {{Identifiers > Local function::twice}} = {{Identifiers > Parameter::n}} {{Braces and Operators > Arrow function::=>}} {{Identifiers > Parameter::n}} {{Braces and Operators > Operation::*}} {{Number::2}}{{Braces and Operators > Semicolon::;}}
    {{Identifiers > Global variable::console}}.{{Object > Method::log}}({{String > String text::"tea}}{{String > Escape Sequence > Valid::\t}}{{String > String text::"}}, {{Regular expression::/\d+/g}})
  {{Braces and Operators > Braces::}}}
{{Braces and Operators > Braces::}}} {{Comments > Block comment::/* end */}}`,
	'XML': String.raw`{{Prologue::<?xml version="1.0"?>}}
{{Comment::<!-- The order list -->}}
{{Tag::<}}{{Tag Name::orders}} {{Attribute Name::day}}{{Tag::=}}{{Attribute Value::"1"}} {{Namespace Prefix::shop}}:{{Attribute Name::open}}{{Tag::=}}{{Attribute Value::"true"}}{{Tag::>}}
    {{Tag::<}}{{Tag Name::item}}{{Tag::>}}{{Tag Data::Tea}} {{Entity Reference::&amp;}} {{Tag Data::milk}}{{Tag::</}}{{Tag Name::item}}{{Tag::>}}
    {{Tag::<}}{{Custom Tag Name::OrderTotal}}{{Tag::/>}} {{Matched Tag::<item>}}
{{Tag::</}}{{Tag Name::orders}}{{Tag::>}}`,
	'XPath': String.raw`//{{Extension Prefix::shop}}:{{Name::order}}{{Brackets::[}}@{{Name::count}} {{Operator::>}} {{Number::2}} {{Keyword::and}} {{Function::contains}}{{Parentheses::(}}{{Name::item}}{{Other::,}} {{String::'tea'}}{{Parentheses::)}}{{Brackets::]}} {{Operator::|}} {{Variable::$rest}}`,
	'XSLT': String.raw`{{XSLT Directive::<xsl:for-each select="order">}}
    <li>{{XSLT Directive::<xsl:value-of select="item"/>}}</li>
{{XSLT Directive::</xsl:for-each>}}`,
	'YAML': String.raw`{{Comment::# the order service}}
{{Key::shop}}{{Sign: brace, comma, etc:::}} {{Anchor/Alias::&main}}
  {{Key::title}}{{Sign: brace, comma, etc:::}} {{Double quoted string::"Orders"}}
  {{Key::mark}}{{Sign: brace, comma, etc:::}} {{String::'tea'}}
  {{Key::open}}{{Sign: brace, comma, etc:::}} {{Text::true}}
  {{Key::tags}}{{Sign: brace, comma, etc::: [}}{{Text::new}}{{Sign: brace, comma, etc::,}} {{Text::hot}}{{Sign: brace, comma, etc::]}}
{{Key::copy}}{{Sign: brace, comma, etc:::}} {{Anchor/Alias::*main}}
{{Key::long}}{{Sign: brace, comma, etc::: >}}
  {{'>' block::joined lines}}
{{Key::exact}}{{Sign: brace, comma, etc::: |}}
  {{'|' block::kept lines}}`,
	'Database': String.raw`{{Console > Statement to execute::SELECT * FROM orders WHERE day =}} {{Parameters > Parameter:::day}}
SELECT count(*) FROM items WHERE order_id = {{Parameters > Parameter usage:::order}}`,
	'SQL': String.raw`{{Comment::-- the orders of one day}}
{{Keyword::CREATE TABLE}} {{Schema::shop}}{{Dot::.}}{{Table::orders}} {{Parentheses::(}}{{Column::id}} {{Type::INT}}{{Comma::,}} {{Column::title}} {{Type::VARCHAR}}{{Parentheses::(}}{{Number token::40}}{{Parentheses::))}}{{Semicolon::;}}

{{Keyword::SELECT}} {{Table or column alias::o}}{{Dot::.}}{{Column::title}}{{Comma::,}} {{Procedure or function::COUNT}}{{Parentheses::(}}*{{Parentheses::)}} {{Keyword::AS}} {{Table or column alias::total}}
{{Keyword::FROM}} {{Table::orders}} {{Table or column alias::o}}
{{Keyword::WHERE}} {{Column::day}} = {{Parameter:::day}} {{Keyword::AND}} {{Column::title}} = {{String token::'tea'}}
  {{Keyword::AND EXISTS}} {{Parentheses::(}}{{Keyword::SELECT}} {{Number token::1}} {{Keyword::FROM}} {{Synthetic entity::dual}} {{Keyword::WHERE}} {{Outer query column::o.id}} > {{Variable::@last}}{{Parentheses::)}}{{Semicolon::;}}
{{External command::\echo done}} {{Bad token::?#}}`,
	'Table Diff': String.raw`{{Fuzzy match - matched::12.50}}  {{Fuzzy match - mismatched::13.00}}  {{Excluded from diff::2026-12-01}}`,
};
// The VCS and Code Review previews show a gutter: the line's attribute and its text.
export const colorSchemeGutterSamples: Record<string, readonly (readonly [path: string | undefined, text: string])[]> = {
	'VCS': [['Editor Gutter > Deleted lines', 'A line was removed under this one'], [undefined, ''], ['Editor Gutter > Modified lines', 'This line was changed'],
		[undefined, ''], ['Editor Gutter > Added lines', 'This line is new'], [undefined, ''],
		['Editor Gutter > Whitespace-modified lines', 'Only the spaces of this line were changed'], [undefined, ''],
		['Editor Gutter > Deleted ignored lines border', 'Left out: a removed line'], ['Editor Gutter > Modified ignored lines border', 'Left out: a changed line'],
		['Editor Gutter > Added ignored lines border', 'Left out: a new line']],
	'Code Review': [[undefined, 'A line as it was'], ['Editor Gutter > Lines changed in code review', 'A line changed in the review'],
		['Editor Gutter > Lines changed in code review', 'Another changed line'], [undefined, 'A line as it was']],
};
// The Diff & Merge preview: three texts, and for each line the kind of change it shows and the word that differs.
export const colorSchemeDiffSample: readonly (readonly (readonly [text: string, change?: string, word?: string])[])[] = [
	[['class Orders {'], ['  int count;', 'Changed', 'int'], [''], ['  void open() {', 'Inserted'], ['  }', 'Inserted'], ['  void sum() {'],
		['    // day', 'Conflict', 'day'], ['  }'], ['}']],
	[['class Orders {'], ['  long count;', 'Changed', 'long'], [''], ['  void sum() {'], ['    // rate', 'Conflict', 'rate'], ['  }'],
		['  void close() {', 'Deleted'], ['  }', 'Deleted'], ['}']],
	[['class Orders {'], ['  short count;', 'Changed', 'short'], [''], ['  void sum() {'], ['    // total', 'Conflict', 'total'], ['  }'], ['}'], [''], ['']],
];
// END ROCKETBRAIN COLOR SCHEME SAMPLES
