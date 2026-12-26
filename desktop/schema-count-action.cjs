'use strict';

// The pinned Code OSS tree renderer knows the view, item context, and exact
// item handle. Add the schema count there instead of inferring an item from a
// click on a shared DOM class after the tree has changed its selection.
const sourcePath = 'src/vs/workbench/browser/parts/views/treeView.ts';
const sourceSha256 = '3b519790521062a0e7362870d7fa116401f5e2cb19c1c5839422a4861937576a';

function replaceOne(source, before, after) {
  const start = source.indexOf(before);
  if (start < 0 || source.indexOf(before, start + before.length) >= 0) {
    throw new Error('The pinned tree renderer insertion point was not unique.');
  }
  return source.slice(0, start) + after + source.slice(start + before.length);
}

function patchSchemaCountAction(source, compiled = false) {
  if (compiled) {
    source = replaceOne(source,
      'let t=_(e,E("")),i=this.labels.create(e,{supportHighlights:!0,hoverDelegate:this._hoverDelegate}),n=IC(i.element,E(".custom-view-tree-node-item-icon")),r=_(i.element,E(".actions")),a=new fo(r,{actionViewItemProvider:this.actionViewItemProvider});return{resourceLabel:i,icon:n,checkboxContainer:t,actionBar:a,container:e}',
      'let t=_(e,E("")),i=this.labels.create(e,{supportHighlights:!0,hoverDelegate:this._hoverDelegate}),n=IC(i.element,E(".custom-view-tree-node-item-icon")),s=_(i.element,E("button.rb-schema-count-action")),r=_(i.element,E(".actions")),a=new fo(r,{actionViewItemProvider:this.actionViewItemProvider});s.type="button",s.hidden=!0,s.title="Click here to display other schemas",s.onpointerdown=v=>v.stopPropagation(),s.onmousedown=v=>v.stopPropagation(),s.ondblclick=v=>v.stopPropagation(),s.onkeydown=v=>{(v.key==="Enter"||v.key===" ")&&v.stopPropagation()};return{resourceLabel:i,icon:n,checkboxContainer:t,actionBar:a,schemaCount:s,container:e}');
    source = replaceOne(source,
      'y=this.getHover(a?.label,r,n);i.actionBar.clear()',
      'y=this.getHover(a?.label,r,n),rbSchemaCount=this.treeViewId==="rocketbrain.databases"&&/ProfileActive$/.test(n.contextValue??"")&&/^\\d+(?: of (?:\\d+\\+?|\\?))?$/.test(c??""),rbSchemaAction=rbSchemaCount?this.menus.getResourceActions([n]).find(v=>v.id==="rocketbrain.db.explorer.selectSchema"):void 0,rbDescription=rbSchemaCount?void 0:c;i.actionBar.clear()');
    source = replaceOne(source, 'setResource({name:p,description:c,resource:R}', 'setResource({name:p,description:rbDescription,resource:R}');
    source = replaceOne(source, 'setResource({name:p,description:c},{title:y', 'setResource({name:p,description:rbDescription},{title:y');
    source = replaceOne(source,
      'if(S)i.icon.className="custom-view-tree-node-item-icon"',
      'i.resourceLabel.element.classList.toggle("rb-data-source-row",this.treeViewId==="rocketbrain.databases"&&/Profile(?:Active)?$/.test(n.contextValue??"")),i.resourceLabel.element.classList.toggle("rb-schema-count-row",rbSchemaCount),i.schemaCount.hidden=!rbSchemaCount,i.schemaCount.disabled=!rbSchemaAction,i.schemaCount.textContent=rbSchemaCount?c??"":"",i.schemaCount.setAttribute("aria-label",`${rbSchemaAction?"Select schemas":"Schemas"}, ${c??""}`),i.schemaCount.onclick=rbSchemaAction?v=>{v.stopPropagation(),this._actionRunner?.run(rbSchemaAction,{$treeViewId:this.treeViewId,$treeItemHandle:n.handle})}:null;if(S)i.icon.className="custom-view-tree-node-item-icon"');
    source = replaceOne(source,
      'let C=this.menus.getResourceActions([n]);if(i.actionBar.push(C,{icon:!0,label:!1})',
      'let C=this.menus.getResourceActions([n]).filter(v=>!rbSchemaAction||v.id!==rbSchemaAction.id);if(i.actionBar.push(C,{icon:!0,label:!1})');
    return source;
  }

  source = replaceOne(source,
    '\treadonly actionBar: ActionBar;\n}',
    '\treadonly actionBar: ActionBar;\n\treadonly schemaCount: HTMLButtonElement;\n}');
  source = replaceOne(source,
    "\t\tconst icon = DOM.prepend(resourceLabel.element, DOM.$('.custom-view-tree-node-item-icon'));\n\t\tconst actionsContainer = DOM.append(resourceLabel.element, DOM.$('.actions'));",
    "\t\tconst icon = DOM.prepend(resourceLabel.element, DOM.$('.custom-view-tree-node-item-icon'));\n\t\tconst schemaCount = DOM.append(resourceLabel.element, DOM.$('button.rb-schema-count-action')) as HTMLButtonElement;\n\t\tschemaCount.type = 'button';\n\t\tschemaCount.hidden = true;\n\t\tschemaCount.title = 'Click here to display other schemas';\n\t\tschemaCount.onpointerdown = event => event.stopPropagation();\n\t\tschemaCount.onmousedown = event => event.stopPropagation();\n\t\tschemaCount.ondblclick = event => event.stopPropagation();\n\t\tschemaCount.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); };\n\t\tconst actionsContainer = DOM.append(resourceLabel.element, DOM.$('.actions'));");
  source = replaceOne(source,
    '\t\treturn { resourceLabel, icon, checkboxContainer, actionBar, container };',
    '\t\treturn { resourceLabel, icon, checkboxContainer, actionBar, schemaCount, container };');
  source = replaceOne(source,
    '\t\tconst title = this.getHover(treeItemLabel?.label, resource, node);',
    "\t\tconst title = this.getHover(treeItemLabel?.label, resource, node);\n\t\tconst hasSchemaCount = this.treeViewId === 'rocketbrain.databases'\n\t\t\t&& /ProfileActive$/.test(node.contextValue ?? '')\n\t\t\t&& /^\\d+(?: of (?:\\d+\\+?|\\?))?$/.test(description ?? '');\n\t\tconst schemaSelectAction = hasSchemaCount\n\t\t\t? this.menus.getResourceActions([node]).find(action => action.id === 'rocketbrain.db.explorer.selectSchema') : undefined;\n\t\tconst displayDescription = hasSchemaCount ? undefined : description;");
  source = replaceOne(source,
    'setResource({ name: label, description, resource: labelResource }',
    'setResource({ name: label, description: displayDescription, resource: labelResource }');
  source = replaceOne(source,
    'setResource({ name: label, description }, {',
    'setResource({ name: label, description: displayDescription }, {');
  source = replaceOne(source,
    '\t\tif (iconUrl) {',
    "\t\ttemplateData.resourceLabel.element.classList.toggle('rb-data-source-row', this.treeViewId === 'rocketbrain.databases' && /Profile(?:Active)?$/.test(node.contextValue ?? ''));\n\t\ttemplateData.resourceLabel.element.classList.toggle('rb-schema-count-row', hasSchemaCount);\n\t\ttemplateData.schemaCount.hidden = !hasSchemaCount;\n\t\ttemplateData.schemaCount.disabled = !schemaSelectAction;\n\t\ttemplateData.schemaCount.textContent = hasSchemaCount ? description ?? '' : '';\n\t\ttemplateData.schemaCount.setAttribute('aria-label', `${schemaSelectAction ? 'Select schemas' : 'Schemas'}, ${description ?? ''}`);\n\t\ttemplateData.schemaCount.onclick = schemaSelectAction ? event => {\n\t\t\tevent.stopPropagation();\n\t\t\tvoid this._actionRunner?.run(schemaSelectAction, { $treeViewId: this.treeViewId, $treeItemHandle: node.handle });\n\t\t} : null;\n\n\t\tif (iconUrl) {");
  source = replaceOne(source,
    '\t\tconst menuActions = this.menus.getResourceActions([node]);',
    '\t\tconst menuActions = this.menus.getResourceActions([node]).filter(action => !schemaSelectAction || action.id !== schemaSelectAction.id);');
  return source;
}

module.exports = { sourcePath, sourceSha256, patchSchemaCountAction };
