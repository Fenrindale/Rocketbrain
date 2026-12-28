'use strict';

const { createDocumentCatalogs }=require('./document-catalog');
const { LANGUAGES, createSqlFormatter, dialectFinder, keywordCaseOf, codeStyleOf, moveOlderStyle, skippedMessage }=require('./sql-code-style');
const { templates,resolveTemplate }=require('./sql-templates');
const { sqlQuickFixes,missingObjectIntent }=require('./sql-quick-fixes');
const { sqlJoinFixes }=require('./sql-join-fixes');
const { writeStep }=require('../one-step-edit');
const { keptJoinCatalog }=require('./kept-server-answers');
const { isProfileConsole: isVirtualProfileConsole }=require('./profile-console-files');
const { sqlEditorForAction } = require('./sql-editor-target');
const { completeStatement, moveStatement, moveElement } = require('./sql-shortcut-edit');
const { fileReference, copyFileTreeReferences, scopedSqlReference } = require('./sql-copy-reference');

function registerSqlEditing(context,vscode,{database,sqlAnalysis,captureDeclarationReference,openDesigner,sources,formatter=createSqlFormatter(vscode,{dialectOf:dialectFinder({database,analysisOf:()=>sqlAnalysis})})}) {
  const isProfileConsole = database.isProfileSql ?? isVirtualProfileConsole;
  // A console is formatted and completed by what is known of its own data source, any other text by the one in front.
  const documents=createDocumentCatalogs({sources,editorSource:database.editorSource,isOwn:isProfileConsole,catalogSnapshot:()=>database.catalogSnapshot(),onDidChangeDatabase:database.onDidChangeDatabase});
  let disposed=false,dropping;
  const moveOlder=()=>{void moveOlderStyle(vscode).catch(()=>{/* What the older settings say still counts (codeStyleOf). */});};
  moveOlder();
  function open(document) {
    if (disposed||!document||document.languageId!=='sql'||document.isClosed) throw Error('Open a SQL document.');
  }
  /** By which rules a text is taken apart to find its statements and words. That knows the quotes of MySQL alone, so the other engines are read with them, but with quotes and backslashes as standard SQL has them. */
  function rulesOf(document) {
    return sources&&database.liveConsoleDialect?.(document)?{sqlMode:['ANSI_QUOTES','NO_BACKSLASH_ESCAPES']}:documents.rulesOf(document);
  }
  function shortcutOptions(document, options = {}) {
    open(document);
    const {dialect,sqlMode}=rulesOf(document);
    const indent=options.insertSpaces===false?'\t':' '.repeat(Math.min(8,Math.max(1,Number(options.tabSize)||2)));
    const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
    return {dialect:dialect||'mysql',sqlMode,indent,keywordCase:keywordCaseOf(codeStyleOf(vscode)),eol,
      layout:(text,from,to)=>formatter.lay(document,text,options,{from,to,sqlMode:documents.rulesOf(document).sqlMode}).edits};
  }
  /** The layout of a document, or of what a range of it touches. ranges: one, or a list of them. */
  function format(document,ranges,options={}) {
    if (disposed||!document||!LANGUAGES.includes(document.languageId)||document.isClosed) throw Error('Open a SQL document.');
    // Do not keep line breaks of the window Reformat File, for the text as it was then.
    const isDropped=dropping?.document===document&&dropping.version===document.version;
    dropping=undefined;
    const more={sqlMode:documents.rulesOf(document).sqlMode,...isDropped&&{style:{'common.KEEP_LINE_BREAKS':false}}},text=document.getText();
    if(!ranges)return formatter.lay(document,text,options,more);
    const parts=[ranges].flat().map(range=>formatter.lay(document,text,options,{from:document.offsetAt(range.start),to:document.offsetAt(range.end),...more}));
    if(parts.length===1)return parts[0];
    // Two ranges beside each other may both change the blanks between them.
    const found=[],skipped=new Map(parts.flatMap(part=>part.skipped.map(item=>[item.start,item])));
    for(const edit of parts.flatMap(part=>part.edits).sort((a,b)=>a.start-b.start||a.end-b.end))if(!found.length||edit.start>=found.at(-1).end&&edit.start>found.at(-1).start)found.push(edit);
    return {edits:found,skipped:[...skipped.values()].sort((a,b)=>a.start-b.start)};
  }
  /** Tells in the status bar which statements stayed as they were. A file that is laid out behind the editor says nothing. */
  function tellSkipped(document,{skipped,edits}) {
    const message=vscode.window.activeTextEditor?.document===document?skippedMessage(document.getText(),skipped,edits.length>0):undefined;
    if(message)vscode.window.setStatusBarMessage?.(message,8000);
  }
  function values(document) {
    return templates(vscode.workspace.getConfiguration('rocketbrain.sql',document.uri).get('templates',[]));
  }
  function edits(document,range,options) {
    const result=format(document,range,options);
    tellSkipped(document,result);
    return result.edits.map(({start,end,text})=>vscode.TextEdit.replace(new vscode.Range(document.positionAt(start),document.positionAt(end)),text));
  }
  async function formatEditor(resource) {
    const editor = sqlEditorForAction(vscode, resource);
    const document=editor?.document;
    // Behind a start the rules of its server still stand on the disk. What was asked for with the window Reformat File counts for this layout.
    if(sources&&document)await documents.load(document).catch(()=>{/* It is laid out by what is known. */});
    const result=format(document,editor?.selection.isEmpty?undefined:editor?.selection,editor?.options);
    if (!result.edits.length&&result.skipped.length)throw Error(skippedMessage(document.getText(),result.skipped));
    tellSkipped(document,result);
    // Many small changes keep the caret, the folds and the bookmarks with their code.
    return result.edits.length>0&&editor.edit(edit=>{for(const {start,end,text} of result.edits)edit.replace(new vscode.Range(document.positionAt(start),document.positionAt(end)),text);});
  }
  /** The edits of the editor's own Format Document. */
  function asked(document,range,options) {
    const now=()=>{try{return edits(document,range,options);}catch{return [];}};
    return sources?documents.load(document).then(now,now):now();
  }
  /** The tables for a template: those the console of a data source sees, or those of what is in front. */
  async function tablesOf(document) {
    return (documents.sourceOf(document)?.isKnown?sqlAnalysis?.consoleCatalog?.(document):undefined)??documents.load(document);
  }
  async function insert(editor,{prefix,table}={}) {
    const document=editor?.document;
    open(document);
    const template=values(document).find(item=>item.prefix===prefix);
    if (!template) throw Error('Choose a known SQL template.');
    const {version}=document,catalog=template.requiresTable?await tablesOf(document):undefined;
    if(document.isClosed||document.version!==version)throw Error('The editor changed. Choose the SQL template again.');
    const snippet=resolveTemplate(template,catalog,table);
    return editor.insertSnippet(new vscode.SnippetString(snippet),editor.selection);
  }
  async function chooseTemplate(resource) {
    const editor=sqlEditorForAction(vscode,resource),document=editor?.document;
    open(document);
    const version=document.version,selection=editor.selection;
    const choice=await vscode.window.showQuickPick(values(document).map(template=>({
      label:template.prefix,description:template.description,template
    })),{title:'Insert SQL Template'});
    if(!choice)return;
    let table;
    if(choice.template.requiresTable) {
      const catalog=await tablesOf(document);
      const candidates=[...(catalog?.tables||[]),...(catalog?.views||[])].filter(item=>
        !choice.template.requiresKey||item.columns?.filter(column=>column.primaryKey).length===1);
      if(!candidates.length)throw Error('Refresh the active schema or choose a template without a table.');
      table=(await vscode.window.showQuickPick(candidates.map(item=>({label:item.name,description:item.kind})),
        {title:'Template Table'}))?.label;
      if(!table)return;
      if((await tablesOf(document))?.revision!==catalog.revision)throw Error('Refresh the template after the active metadata changes.');
    }
    if(document.isClosed||document.version!==version||!editor.selection.isEqual(selection)) {
      throw Error('The editor changed. Choose the SQL template again.');
    }
    return insert(editor,{prefix:choice.template.prefix,table});
  }
  const command=(id,operation)=>vscode.commands.registerCommand(id,async(...args)=>{
    try{return await operation(...args);}
    catch(error){if(!disposed)await vscode.window.showErrorMessage('Rocketbrain SQL: '+error.message);}
  });
  const fixCommand='rocketbrain.sql.applyReviewedQuickFix';
  const joinFixCommand='rocketbrain.sql.applyJoinQuickFix';
  const missingCommand='rocketbrain.sql.designMissingObject';
  const joinIdentity=()=>JSON.stringify(database.liveCatalogIdentity());
  const nameIdentity=catalog=>JSON.stringify([joinIdentity(),catalog?.database,catalog?.revision,catalog?.cachedMetadata?.id]);
  // The light bulb is asked for at every caret move and key. Without the data sources the workbench hands out a copy of the whole catalog each
  // time, so one is kept for each state of the database; what a chosen action checks before it changes the text is read anew.
  let liveCopy;
  /** The catalog of the connection in front. Undefined or null while nothing is connected. */
  function liveCatalog(isNew) {
    if(sources)return sources.front()?.metadata?sources.peek(sources.front().id):undefined;
    if(isNew||!database.onDidChangeDatabase)return database.liveCatalogSnapshot();
    return liveCopy??=database.liveCatalogSnapshot();
  }
  const keptJoins=keptJoinCatalog(request=>database.joinCompletionCatalog(request),()=>nameIdentity(liveCatalog()));
  const projected=(document,offset)=>sqlAnalysis?.virtualActive(document)||sqlAnalysis?.scriptContextAt?.(document,offset);
  function objectAction(document,offset,catalog=liveCatalog(true)) {
    if (!openDesigner||disposed||!vscode.workspace.isTrusted||!catalog||document.isClosed||
        isProfileConsole(document)||projected(document,offset)) return null;
    return missingObjectIntent(document.getText(),offset,catalog);
  }
  async function joinActions(document,offset,cancellation,catalog=liveCatalog(true),relations=database.joinCompletionCatalog) {
    const identity=joinIdentity(),version=document.version;
    if(!catalog||!identity||identity==='null'||isProfileConsole(document))return [];
    const current=()=>!disposed&&!cancellation?.isCancellationRequested&&vscode.workspace.isTrusted&&
      !document.isClosed&&document.version===version&&joinIdentity()===identity&&!projected(document,offset);
    if(!current())return [];
    const fixes=await sqlJoinFixes(document.getText(),offset,catalog,relations);
    return current()?fixes.map(fix=>({...fix,identity,version})):[];
  }
  async function applyShortcut(plan) {
    const editor = vscode.window.activeTextEditor;
    const document = editor?.document;
    if (disposed || !vscode.workspace.isTrusted || document?.languageId !== 'sql' || document.isClosed ||
        editor.selections.length !== 1 || !['file', 'untitled'].includes(document.uri.scheme)) return false;
    const { selection } = editor;
    const selected = { anchor: document.offsetAt(selection.anchor), active: document.offsetAt(selection.active) };
    const result = plan(document.getText(), selected, shortcutOptions(document, editor.options));
    if (!result) return false;
    if (!await writeStep(vscode, editor, result.edits, [result.anchor, result.active], { within: [selected.active, selected.active] })) return false;
    const { active } = editor.selection;
    editor.revealRange(new vscode.Range(active, active), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    return true;
  }
  async function copyReference(resource) {
    const editor = sqlEditorForAction(vscode, resource);
    const document = editor?.document;
    open(document);
    const selection = editor.selection, version = document.version;
    const fallback = fileReference(vscode, document, selection.active.line);
    let captured = captureDeclarationReference?.(document, selection.active);
    if (!captured && isProfileConsole(document)) {
      const text = document.getText(), offset = document.offsetAt(selection.active);
      const scoped = await database.captureProfileSqlCopyCatalog?.(document).catch(() => undefined);
      const match = scoped && scopedSqlReference(text, offset, scoped.catalog);
      if (match) {
        captured = {
          text: match.text ?? fileReference(vscode, document, document.positionAt(match.offset).line),
          assertCurrent:scoped.assertCurrent
        };
      }
    } else if (!captured) {
      captured = await sqlAnalysis?.captureCopyReference?.(resource);
    }
    if (disposed || document.isClosed || document.version !== version || vscode.window.activeTextEditor !== editor ||
        !editor.selection.isEqual(selection) || !editor.selection.active.isEqual(selection.active)) return false;
    captured?.assertCurrent();
    await vscode.env.clipboard.writeText(captured?.text ?? fallback);
    return true;
  }
  const subscriptions=[
    documents,
    vscode.workspace.onDidGrantWorkspaceTrust?.(moveOlder),
    database.onDidChangeDatabase?.(()=>{liveCopy=undefined;keptJoins.clear();}),
    // A statement of a console that ran may have made another foreign key.
    database.onDidChangeProfileSessions?.(()=>keptJoins.clear()),
    command('rocketbrain.sql.format',formatEditor),
    // The preview of Editor > Code Style > SQL. Without an answer the page shows a sample of its own.
    vscode.commands.registerCommand('rocketbrain.sql.codeStyle.preview',request=>{try{return require('./sql-code-style-preview').previewOf(request);}catch{return undefined;}}),
    command('rocketbrain.sql.dropLineBreaks',(isWanted=true)=>{const document=isWanted?vscode.window.activeTextEditor?.document:undefined;dropping=document&&{document,version:document.version};}),
    command('rocketbrain.sql.insertTemplate',chooseTemplate),
    command('rocketbrain.sql.copyReference',copyReference),
    command('rocketbrain.sql.copyFileReferences', selected => copyFileTreeReferences(vscode, selected)),
    command('rocketbrain.sql.completeStatement', () => applyShortcut(completeStatement)),
    command('rocketbrain.sql.moveStatementUp', () => applyShortcut((source, selection, options) => moveStatement(source, selection, -1, options))),
    command('rocketbrain.sql.moveStatementDown', () => applyShortcut((source, selection, options) => moveStatement(source, selection, 1, options))),
    command('rocketbrain.sql.moveElementLeft', () => applyShortcut((source, selection, options) => moveElement(source, selection, -1, options))),
    command('rocketbrain.sql.moveElementRight', () => applyShortcut((source, selection, options) => moveElement(source, selection, 1, options))),
    vscode.commands.registerCommand(fixCommand,async frame=>{
      if(disposed||!vscode.workspace.isTrusted||!Number.isSafeInteger(frame?.offset))return false;
      const document=vscode.workspace.textDocuments.find(item=>item.uri.toString()===frame?.uri);
      const catalog=sources?documents.front():database.catalogSnapshot();
      if(!document||document.isClosed||isProfileConsole(document)||projected(document,frame.offset)||
          document.version!==frame.version||nameIdentity(catalog)!==frame.identity)return false;
      const fix=sqlQuickFixes(document.getText(),frame.offset,catalog).find(item=>item.replacement===frame.replacement&&
        item.start===frame.start&&item.end===frame.end);
      if(!fix)return false;
      const change=new vscode.WorkspaceEdit();
      change.replace(document.uri,new vscode.Range(document.positionAt(fix.start),document.positionAt(fix.end)),fix.replacement);
      return vscode.workspace.applyEdit(change);
    }),
    vscode.commands.registerCommand(joinFixCommand,async frame=>{
      const document=vscode.workspace.textDocuments.find(item=>item.uri.toString()===frame?.uri);
      if(!document||!Number.isSafeInteger(frame.offset)||frame.version!==document.version||frame.identity!==joinIdentity())return false;
      const verified=(await joinActions(document,frame.offset)).find(item=>item.title===frame.title&&item.replacement===frame.replacement&&item.start===frame.start);
      if(!verified||verified.version!==frame.version||verified.identity!==frame.identity||document.version!==frame.version)return false;
      const edit=new vscode.WorkspaceEdit(),at=document.positionAt(verified.start);
      edit.insert(document.uri,at,verified.replacement);
      return vscode.workspace.applyEdit(edit);
    }),
    vscode.commands.registerCommand(missingCommand,async frame=>{
      const document=vscode.workspace.textDocuments.find(item=>item.uri.toString()===frame?.uri);
      if (!document||!Number.isSafeInteger(frame.offset)) return false;
      const current=()=>!disposed&&vscode.workspace.isTrusted&&!document.isClosed&&
        document.version===frame.version&&joinIdentity()===frame.identity&&!projected(document,frame.offset);
      if (!current()) return false;
      const verified=objectAction(document,frame.offset);
      if (!verified||verified.title!==frame.title) return false;
      const {title,...request}=verified;
      return openDesigner({...request, assertSqlSourceCurrent:()=>{
        if (!current()) throw Error('The source or active database changed. Invoke the SQL quick fix again.');
      }});
    }),
    vscode.languages.registerCodeActionsProvider({language:'sql'},
      {async provideCodeActions(document,range,_context,cancellation){
        const offset=document.offsetAt(range.start);
        if(disposed||!vscode.workspace.isTrusted||isProfileConsole(document)||projected(document,offset))return [];
        const live=liveCatalog(),catalog=live??documents.front();
        const identity=nameIdentity(catalog);
        const nameActions=sqlQuickFixes(document.getText(),offset,catalog).map(fix=>{
          const action=new vscode.CodeAction('Use '+fix.replacement,vscode.CodeActionKind.QuickFix);
          action.command={command:fixCommand,title:action.title,arguments:[{
            uri:document.uri.toString(),version:document.version,identity,offset,start:fix.start,end:fix.end,replacement:fix.replacement
          }]};
          return action;
        });
        const joins=await joinActions(document,offset,cancellation,live,database.joinCompletionCatalog&&keptJoins);
        const missing=objectAction(document,offset,live);
        if (missing&&!cancellation?.isCancellationRequested) {
          const action=new vscode.CodeAction(missing.title,vscode.CodeActionKind.QuickFix);
          action.command={command:missingCommand,title:action.title,arguments:[{
            uri:document.uri.toString(),version:document.version,offset,identity:joinIdentity(),title:missing.title
          }]};
          nameActions.push(action);
        }
        return [...nameActions,...joins.map(fix=>{
          const action=new vscode.CodeAction(fix.title,vscode.CodeActionKind.QuickFix);
          action.command={command:joinFixCommand,title:action.title,arguments:[{
            uri:document.uri.toString(),offset,title:fix.title,replacement:fix.replacement,start:fix.start,
            version:fix.version,identity:fix.identity
          }]};
          return action;
        })];
      }},{providedCodeActionKinds:[vscode.CodeActionKind.QuickFix]}),
    vscode.languages.registerDocumentFormattingEditProvider(LANGUAGES.map(language=>({language})),{
      provideDocumentFormattingEdits(document,options){return asked(document,undefined,options);}
    }),
    vscode.languages.registerDocumentRangeFormattingEditProvider(LANGUAGES.map(language=>({language})),{
      provideDocumentRangeFormattingEdits(document,range,options){return asked(document,range,options);},
      provideDocumentRangesFormattingEdits(document,ranges,options){return ranges.length?asked(document,ranges,options):[];}
    }),
    vscode.languages.registerCompletionItemProvider({language:'sql'},{
      provideCompletionItems(document,position) {
        try{
          const line=document.lineAt(position.line).text.slice(0,position.character);
          const prefix=/^[ \t]*([A-Za-z][A-Za-z0-9-]*)$/.exec(line)?.[1];
          if(!prefix)return [];
          return values(document).filter(item=>!item.requiresTable&&item.prefix.startsWith(prefix)).map(template=>{
            const item=new vscode.CompletionItem(template.prefix,vscode.CompletionItemKind.Snippet);
            item.insertText=new vscode.SnippetString(template.body);
            item.detail=template.description;
            item.range=new vscode.Range(position.translate(0,-prefix.length),position);
            return item;
          });
        }catch{return [];}
      }
    })
  ];
  return {format,insert,dispose(){
    if(disposed)return;
    disposed=true;
    liveCopy=undefined;keptJoins.clear();
    for(const subscription of subscriptions)subscription?.dispose();
  }};
}

module.exports={registerSqlEditing};
