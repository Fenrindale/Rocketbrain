import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root=process.cwd();
const cacheRoot=process.env.ROCKETBRAIN_IDEA_AUDIT_CACHE || 'D:/Workspace/Rocketbrain-Reference-Audit-20261202';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const write=(file,value)=>fs.writeFileSync(file,`${JSON.stringify(value,null,2)}\n`);
const classification=read(path.join(root,'docs/idea-official-topic-classification-20261202.json'));
const summary=read(path.join(cacheRoot,'idea-provisional-page-summaries.json')).summaries;
const outputFile=path.join(root,'docs/idea-official-provisional-body-review-20261202.json');
const priorReview=fs.existsSync(outputFile)?read(outputFile):null;
const priorByNumber=new Map((priorReview?.entries||[]).map(x=>[x.number,x]));
const projectReview=read(path.join(cacheRoot,'idea-project-vcs-provisional-review.json')).rows;
const webReview=read(path.join(cacheRoot,'idea-web-provisional-review.json')).rows;
const override=new Map();
function assign(numbers, verdict, relatedIds, reason) {
  for(const number of numbers){
    if(override.has(number))throw new Error(`Duplicate ${number}`);
    override.set(number,{verdict,relatedIds,reason});
  }
}

// Exact source-entry differences from the project/VCS/IDE-setting parallel body review.
const groupId={
  'file-type-associations':79,'file-scopes-colors':80,'presentation-assistant':81,
  'tool-window-speed-search':82,'github-fork-sync':83,'git-issue-navigation':84,
  'hosted-code-snippet-sharing':85,'git-commit-signing':86,'git-tag-management':87,
  'project-vcs-root-mapping':88,
};
for(const row of projectReview){
  const verdict={'existing':'existing-row','relink-existing':'existing-row','new-candidate':'new-candidate','reference-or-out-of-scope':'reference-or-troubleshooting'}[row.verdict];
  if(!verdict)throw new Error(`Unknown parallel verdict ${row.verdict}`);
  const ids=row.group?[`IDEA-OFFICIAL-GAP-${String(groupId[row.group]).padStart(3,'0')}`]:row.relatedIds;
  assign([row.number],verdict,ids,row.reason);
}
const webGroupId={'web-live-edit-dom':116,'css-preprocessor-transpilation':117};
for(const row of webReview){
  const verdict={'existing-row':'existing-row','relink-existing':'existing-row','existing-gap-group':'existing-gap-group','new-candidate':'new-candidate','plugin-or-edition-condition':'plugin-or-edition-condition','reference-or-troubleshooting':'reference-or-troubleshooting'}[row.verdict];
  if(!verdict)throw new Error(`Unknown web verdict ${row.verdict}`);
  const ids=row.group?[`IDEA-OFFICIAL-GAP-${String(webGroupId[row.group]).padStart(3,'0')}`]:(row.relatedIds.length?row.relatedIds:row.priorIds);
  assign([row.number],verdict,ids,row.reason);
}

// Analysis, build, refactoring, debug, run, and tests.
assign([7], 'existing-row',['IDEA-088'],'Memory snapshot exploration belongs to heap analysis, not CPU or thread profiling.');
assign([10], 'existing-row',['IDEA-087','IDEA-088'],'Profiler snapshot comparison concerns CPU and memory reports.');
assign([11,15,24,30], 'existing-row',['IDEA-087'],'CPU/allocation live charts and profiling settings belong to CPU profiling.');
assign([13], 'existing-row',['IDEA-087','IDEA-088'],'Creating/opening profiler snapshots maps to CPU and memory reports.');
assign([55,56,60], 'reference-or-troubleshooting',[],'The body is a migration or build tutorial rather than an independent IDE action.');
assign([54], 'new-candidate',['IDEA-OFFICIAL-GAP-100'],'POM Extract Managed Dependency and Introduce Property are dedicated refactor actions.');
assign([61], 'existing-row',['IDEA-070','IDEA-084'],'Gradle test integration refines build and Java test rows.');
assign([62], 'existing-row',['IDEA-069','IDEA-084'],'Maven test integration refines build and Java test rows.');
assign([76], 'new-candidate',['IDEA-OFFICIAL-GAP-098'],'Extract/Introduce Parameter is not the existing Change Signature action.');
assign([80], 'new-candidate',['IDEA-OFFICIAL-GAP-099'],'Find and Replace Code Duplicates edits call sites after detection; baseline only states detection.');
assign([100], 'reference-or-troubleshooting',[],'The body is a glossary for build-tool terminology.');
assign([101], 'existing-row',['IDEA-069','IDEA-070','IDEA-071'],'Build import/sync belongs to Maven, Gradle, and module models.');
assign([103], 'new-candidate',['IDEA-OFFICIAL-GAP-096'],'Bytecode Viewer opens compiled class bytecode; build/index rows do not describe this screen.');
assign([311], 'new-candidate',['IDEA-OFFICIAL-GAP-097'],'The debugger Memory tab tracks live instances and references; heap dumps are a different entry.');
assign([317], 'existing-row',['IDEA-001','IDEA-075','IDEA-080'],'Debug tool window layout spans application UI, session, frames, and variables.');
assign([320], 'existing-row',['IDEA-076'],'Logpoints are non-suspending logging breakpoints, not method/exception breakpoints.');
assign([711], 'existing-row',['IDEA-068'],'Deployment Console is an application-server deployment result surface.');
assign([717], 'new-candidate',['IDEA-OFFICIAL-GAP-101'],'Run Anything has a dedicated double-Ctrl popup with command suggestions and recent project launching.');
assign([745], 'reference-or-troubleshooting',[],'The page is a supported-framework list; execution and result actions have separate pages.');

// Integrated tools, Kotlin, and non-JVM file formats.
assign([396], 'existing-row',['IDEA-049'],'Kotlin interactive snippets belong to scratch/interactive experimentation.');
assign([431], 'new-candidate',['IDEA-OFFICIAL-GAP-061'],'The IDE command-line protocol is already a requirement candidate; terminal emulation is unrelated.');
assign([436,437,458,466,468], 'existing-row',['IDEA-110'],'Notebook actions belong to Jupyter support, conditional on Python/Jupyter plugins.');
assign([450], 'plugin-or-edition-condition',[],'JShell Console is a separately installed plugin in 2026.3, so IDEA-049 must not imply default availability.');
assign([644,646,675,676], 'existing-row',['IDEA-109'],'Python actions belong to IDEA-109 but require the Python plugin.');
assign([653,654,692], 'plugin-or-edition-condition',[],'XML-Java binding uses separate JAX-WS/Ultimate support; HTML/CSS and language injection are false matches.');
assign([656,657], 'new-candidate',['IDEA-OFFICIAL-GAP-089'],'XSD-to-XML and XML-to-XSD file generation produce distinct artifacts beyond DTD generation.');
assign([668], 'new-candidate',['IDEA-OFFICIAL-GAP-090'],'JSON/JSON5 and schema-aware editing are not HTML/CSS editing or language injection.');
assign([670], 'new-candidate',['IDEA-OFFICIAL-GAP-091'],'Markdown authoring and preview are not HTML/CSS editing or language injection.');
assign([679,690], 'new-candidate',['IDEA-OFFICIAL-GAP-092'],'XML authoring and external XSD/DTD reference resolution are separate from HTML/CSS and injected strings.');
assign([684], 'new-candidate',['IDEA-OFFICIAL-GAP-093'],'Shell script coding and run/debug are separate from HTML/CSS and injected strings.');
assign([691], 'new-candidate',['IDEA-OFFICIAL-GAP-094'],'XML-specific refactor menu, scope, and preview are separate from HTML/CSS and injected strings.');
assign([698], 'new-candidate',['IDEA-OFFICIAL-GAP-095'],'YAML schemas, anchors, inspections, and formatting are separate from HTML/CSS and injected strings.');

// JVM framework pages with a clear plugin/edition boundary or refined existing row.
assign([502,565], 'existing-row',['IDEA-120'],'Scene Builder and JavaFX packaging are explicitly in the JavaFX row.');
assign([506], 'existing-row',['IDEA-062'],'JPA entity diagram relationship editing belongs to the Persistence diagram row.');
assign([510], 'existing-row',['IDEA-046','IDEA-OFFICIAL-GAP-096'],'Scala bytecode inspection uses Scala support and the Bytecode Viewer workflow.');
assign([512,514,515,517,519,536,551,556,604,629,630,631,632], 'plugin-or-edition-condition',[],'The body requires a non-default framework or JPA Buddy/JAX-WS plugin; broad Java/Spring rows do not make it a default feature.');
assign([534], 'reference-or-troubleshooting',[],'The body is a Groovy/JDK setup walkthrough rather than a separate action.');
assign([538], 'existing-row',['IDEA-047'],'Groovy Interactive Console is explicitly within the Groovy/console row.');
assign([542], 'existing-row',['IDEA-062','IDEA-071'],'Hibernate/JPA facet settings belong to Persistence and module configuration.');
assign([543], 'existing-row',['IDEA-060'],'Hibernate console runs HQL/JPQL as covered by the query-console row.');
assign([562], 'existing-row',['IDEA-015','IDEA-047'],'Groovy navigation is a language-specific use of source navigation.');
assign([572], 'existing-row',['IDEA-066','IDEA-073'],'Quarkus run configuration belongs to Quarkus and run configuration rows.');
assign([585], 'existing-row',['IDEA-046','IDEA-084'],'Scala test configuration needs Scala support and test execution.');
assign([598], 'existing-row',['IDEA-051'],'Spring Boot project wizard belongs to the Spring Initializr row.');
assign([603], 'existing-row',['IDEA-051','IDEA-073'],'Spring Boot run configuration refines Spring and run configuration rows.');
assign([607], 'existing-row',['IDEA-014','IDEA-051'],'Spring file templates belong to new-file templates in Spring projects.');
assign([624], 'existing-row',['IDEA-046'],'ScalaCLI is a Scala workflow dependent on an external command-line tool.');

// Deployment/remote: separate remote debugging from generic infrastructure management.
assign([339], 'new-candidate',['IDEA-OFFICIAL-GAP-114'],'Kubernetes pod troubleshooting/debugging has a debugger attach and result flow beyond cluster browsing.');
assign([340,341,366,367], 'new-candidate',['IDEA-OFFICIAL-GAP-115'],'Java/Spring run and debug inside Docker/Compose needs container-aware launch and source mapping.');
assign([705], 'reference-or-troubleshooting',[],'OpenTelemetry tracing/metrics documentation describes remote-service observability.');
assign([704,707,708], 'reference-or-troubleshooting',[],'Licensing, security, and system requirements explain constraints, not independent in-IDE actions.');
assign([381,383,385,392], 'reference-or-troubleshooting',[],'Dev Container limitations, prerequisites, credential, and SSH-key notes refine setup but are not separate actions.');

// Navigation, editor, and file behavior.
assign([1035], 'new-candidate',['IDEA-OFFICIAL-GAP-102'],'Bookmarks and their lists/mnemonics are not recent-file history.');
assign([1045], 'new-candidate',['IDEA-OFFICIAL-GAP-103'],'Writing/generating Javadoc and exporting API docs are not Quick Documentation lookup.');
assign([1047], 'existing-row',['IDEA-017','IDEA-018','IDEA-019'],'Source hierarchy includes call, type, and file structure views.');
assign([405], 'new-candidate',['IDEA-OFFICIAL-GAP-108'],'Sticky Lines is an interactive editor scroll/navigation setting.');
assign([638], 'new-candidate',['IDEA-OFFICIAL-GAP-109'],'Automatic save triggers and revert differ from Local History recovery.');
assign([1196], 'new-candidate',['IDEA-OFFICIAL-GAP-104'],'Command completion suggests IDE actions rather than code symbols.');
assign([1197], 'new-candidate',['IDEA-OFFICIAL-GAP-111'],'Smart Keys auto-closes paired characters with settings and caret behavior.');
assign([1202,1217], 'new-candidate',['IDEA-OFFICIAL-GAP-110'],'Per-file/project encoding and line ending conversion are not code formatting.');
assign([1204], 'new-candidate',['IDEA-OFFICIAL-GAP-105'],'Local-model Full Line suggestions are distinct from type-aware symbol completion and edition-gated.');
assign([1211,1222], 'new-candidate',['IDEA-OFFICIAL-GAP-112'],'Implement/Override chooser generates inherited methods; the existing generation row lists other constructs.');
assign([1220], 'new-candidate',['IDEA-OFFICIAL-GAP-106'],'Record/edit/play macro is unrelated to Live Template expansion.');
assign([1227], 'new-candidate',['IDEA-OFFICIAL-GAP-107'],'Regex Search Inspection creation differs from structural search and replace.');
assign([1230], 'existing-gap-group',['BOTH-WF-FIND-REPLACE-001'],'Project-wide text/regex search belongs to the prior search requirement, not structural search.');
assign([1238], 'new-candidate',['IDEA-OFFICIAL-GAP-113'],'Surround With has a dedicated chooser and applies templates to selected statements.');

// A provisional page remains linked to its existing row when its body describes
// that row's workflow; this is a documentation-screen decision, not UI parity.
const byProjectNumber=new Set(projectReview.map(x=>x.number));
const reviewed=summary.map(x=>{
  const original=classification.entries.find(y=>y.number===x.number);
  if(!original || original.url!==x.url || (!priorByNumber.has(x.number)&&original.basis!=='topic-family-title-match-provisional'))throw new Error(`Index mismatch ${x.number}`);
  const prior=priorByNumber.get(x.number);
  const originalIds=prior?.previousRelatedIds||original.relatedIds;
  const originalClass=prior?.previousClass||original.class;
  const body=fs.readFileSync(x.localPath,'utf8');
  if(createHash('sha256').update(body).digest('hex')!==x.sha256)throw new Error(`Body hash mismatch ${x.number}`);
  const correction=override.get(x.number);
  const verdict=correction?.verdict||'existing-row';
  const relatedIds=correction?.relatedIds||originalIds;
  return {
    number:x.number,category:x.category,title:x.title,officialUrl:x.url,bodySha256:x.sha256,bodyBytes:x.bytes,
    previousClass:originalClass,previousRelatedIds:originalIds,
    verdict,relatedIds,decisionReason:correction?.reason||'Opening and action headings appear related to the stated existing row; installed entry and behavior remain to be checked.',
    correctionKind:correction?'explicit-body-recheck':'retained-provisional-after-body-screen',
    evidence:{headings:x.headings.slice(0,5),procedureCount:x.procedureCount,conditionLines:x.conditionLines.slice(0,3)},
    reviewDepth:byProjectNumber.has(x.number)?'official-body-selected-action-passages':'official-body-headings-opening-and-condition-passages',
    directInstalledObservation:false,rocketbrainParityVerified:false,
    uncertainty:'Original installed UI and Rocketbrain parity remain unverified; unmodified mappings may still need procedure-level review.'
  };
});
if(reviewed.length!==338 || new Set(reviewed.map(x=>x.number)).size!==338)throw new Error('338 review cardinality');
const counts=Object.fromEntries([...new Set(reviewed.map(x=>x.verdict))].sort().map(v=>[v,reviewed.filter(x=>x.verdict===v).length]));
const ledger={schemaVersion:1,asOf:'2026-12-02',sourceIndex:classification.sourceIndex,method:'338 formerly provisional title-family mappings were downloaded and hashed. Headings, opening and condition passages were screened for all; selected action passages were read more deeply. These are documentation decisions, not original UI or Rocketbrain verification.',checkedBodyCount:338,explicitCorrections:reviewed.filter(x=>x.correctionKind==='explicit-body-recheck').length,retainedProvisional:reviewed.filter(x=>x.correctionKind==='retained-provisional-after-body-screen').length,directInstalledObservationCount:0,rocketbrainParityVerifiedCount:0,counts,entries:reviewed};
write(outputFile,ledger);
const patched=structuredClone(classification);
patched.schemaVersion=3;
patched.scope='All 27 categories and 1244 official 2026.3 topic titles; 255 former unknown and 338 former family-provisional pages body-screened';
if(!patched.classificationNote.includes('Another 338 former family-provisional pages'))patched.classificationNote+=' Another 338 former family-provisional pages were body-screened; 129 mappings remain provisional after that screen. No original UI or Rocketbrain parity is inferred.';
patched.provisionalBodyReview='docs/idea-official-provisional-body-review-20261202.json';
patched.provisionalBodyReviewedCount=338;
patched.bodyReviewedCount=593;
const byNumber=new Map(reviewed.map(x=>[x.number,x]));
patched.entries=patched.entries.map(e=>{
  const x=byNumber.get(e.number);
  return x?{...e,class:x.verdict,relatedIds:x.relatedIds,basis:x.decisionReason,depth:x.reviewDepth,bodySha256:x.bodySha256,correctionKind:x.correctionKind}:e;
});
patched.classCounts=Object.fromEntries([...new Set(patched.entries.map(x=>x.class))].sort().map(v=>[v,patched.entries.filter(x=>x.class===v).length]));
patched.categoryCounts=[...new Set(patched.entries.map(x=>x.category))].map(category=>({category,count:patched.entries.filter(x=>x.category===category).length,classes:Object.fromEntries([...new Set(patched.entries.filter(x=>x.category===category).map(x=>x.class))].sort().map(v=>[v,patched.entries.filter(x=>x.category===category&&x.class===v).length]))}));
if(patched.entries.length!==1244||Object.values(patched.classCounts).reduce((a,b)=>a+b,0)!==1244)throw new Error('1244 index cardinality');
write(path.join(root,'docs/idea-official-topic-classification-20261202.json'),patched);
console.log(JSON.stringify({reviewed:338,explicit:ledger.explicitCorrections,retainedProvisional:ledger.retainedProvisional,counts,all1244:patched.classCounts},null,2));
