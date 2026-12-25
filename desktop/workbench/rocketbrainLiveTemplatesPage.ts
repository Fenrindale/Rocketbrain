import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';
import { gitButton, gitDialog, gitInput, gitPart, type GitDialogHost } from './rocketbrainGitDialogs.js';
import { chooseNumbered, javaWords } from './rocketbrainRefactoring.js';

// BEGIN ROCKETBRAIN LIVE TEMPLATES PAGE
// Editor > Live Templates as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-live-templates-0261.png and .json,
// with Java's sout selected in -sout-0261.*; orig-dg/settings-live-templates-0261.png and .json, with SQL's col selected in
// -col-0261.*; every row in the -allrows-0261.txt files; the menus, lists and windows in orig-idea and orig-dg/pages-0324). A
// bordered list with Add, Remove, Duplicate and Restore over a tree of language groups, folded at first, each template with a check
// box and its abbreviation; under it the selected template's abbreviation, description, text, Edit Variables, its options and where
// it applies. The templates come from src/live-templates and are Rocketbrain's own; what is changed is kept in the setting
// rocketbrain.liveTemplates. The originals' other rows keep the recorded mark and are disabled, without a description or text.

// A template's abbreviation, or a group inside a language group with its own templates.
export type LiveTemplateRow = string | readonly [name: string, abbreviations: readonly string[]];
export type LiveTemplateGroup = readonly [name: string, rows: readonly LiveTemplateRow[]];

export const liveTemplateGroups: Record<'java' | 'database', readonly LiveTemplateGroup[]> = {
	// orig-idea/settings-live-templates-allrows-0261.txt: 15 groups, 1113 templates.
	java: [
		['Groovy', [
			'fori', 'geti', 'ifn', 'inn', 'inst', 'itar', 'itco', 'iten', 'iter', 'itit', 'itli', 'ittok', 'lazy', 'lst', 'main', 'mn',
			'mx', 'prsf', 'psf', 'psfi', 'psfs', 'psvm', 'ritar', 'serr', 'souf', 'sout', 'soutm', 'soutp', 'soutv', 'St', 'thr',
		]],
		['HTML/XML', [
			'CD', 'T',
		]],
		['HTTP Request', [
			'auth', 'authObj', 'AuthorizationToken', 'BearerToken', 'env', 'fptr', 'gqlr', 'gtr', 'gtrp', 'jsonPath', 'mptr', 'ptr',
			'ptrp', 'ssl', 'var', 'wsr', 'xpath',
		]],
		['Java', [
			// The two groups inside Java, opened in orig-idea/settings-live-templates-nested-0261.txt.
			['Instance \'main\' methods for implicitly declared classes', ['main', 'maina', 'psvm', 'psvma']],
			['Instance \'main\' methods for normal classes', ['main', 'maina', 'psvm', 'psvma']], 'C', 'else-if',
			'fori', 'geti', 'I', 'ifn', 'inn', 'inst', 'iop', 'ior', 'itar', 'itco', 'iten', 'iter', 'itit', 'itli', 'itm', 'ittok',
			'lazy', 'lst', 'main', 'mn', 'mx', 'prsf', 'psf', 'psfi', 'psfs', 'psvm', 'ritar', 'RL', 'serr', 'serrc', 'souf', 'sout',
			'soutc', 'soutm', 'soutp', 'soutv', 'St', 'sts', 'thr', 'toar', 'WL',
		]],
		['JavaScript', [
			'arf', 'assert', 'defn', 'error', 'exportall', 'exportfrom', 'exportitems', 'flow', 'fori', 'forin', 'forof', 'importdefault',
			'importitems', 'importns', 'info', 'itar', 'iter', 'itera', 'itin', 'log', 'moduleexports', 'ref', 'ritar', 'trace', 'us',
			'warn',
		]],
		['JavaScript Testing', [
			'af', 'afe', 'bf', 'bfe', 'descr', 'it',
		]],
		['Kotlin', [
			'anonymous', 'closure', 'exfun', 'exval', 'exvar', 'fun0', 'fun1', 'fun2', 'ifn', 'inn', 'interface', 'iter', 'main', 'maina',
			'maino', 'object', 'psvm', 'psvma', 'psvmo', 'serr', 'singleton', 'sout', 'soutf', 'soutp', 'soutv', 'void',
		]],
		['Maven', [
			'dep', 'pl', 'repo',
		]],
		['OpenAPI Specifications (.json)', [
			'endp', 'opnp', 'swag',
		]],
		['OpenAPI Specifications (.yaml)', [
			'endp', 'opnp', 'swag',
		]],
		['Shell Script', [
			'array add (Add new item to the end of array)', 'array all (All array elements)', 'array at index (Elements at index)',
			'array create (Create array)', 'array delete (Delete array)', 'array delete at (Delete from array)',
			'array iteration (Iterate through array)', 'array length (Array length)', 'array set element (Array set element at index)',
			'cmd', 'cmd success check (Cmd success check)', 'curl', 'find', 'fori', 'git branch create (Create branch)',
			'git commit (Commit changes)', 'git push (Push branch to remote)', 'heredoc', 'mkdir', 'rm',
			'system info linux (Linux system information)', 'system info mac (Mac OS system information)',
			'system kernel info (Kernel information)', 'tar compress (tar compress)', 'tar decompress (tar decompress)', 'xargs',
		]],
		['xsl', [
			'ai', 'an', 'ats', 'atsm', 'cos', 'ctn', 'ctnwp', 'cwt', 'cwto', 'fe', 'it', 'kn', 'o', 'pn', 'tm', 'tmm', 'tn', 'tt', 'vn',
			'vns', 'vos', 'wp', 'wpn', 'wt',
		]],
		['Zen CSS', [
			'!', '@f', '@f+', '@ff', '@i', '@import', '@kf', '@m', 'ac', 'ac:c', 'ac:fe', 'ac:fs', 'ac:s', 'ac:sa', 'ac:sb', 'ai', 'ai:b',
			'ai:c', 'ai:fe', 'ai:fs', 'ai:s', 'anim', 'anim-', 'animdel', 'animdir', 'animdir:a', 'animdir:ar', 'animdir:n', 'animdir:r',
			'animdur', 'animfm', 'animfm:b', 'animfm:bh', 'animfm:bt', 'animfm:f', 'animic', 'animic:i', 'animn', 'animps', 'animps:p',
			'animps:r', 'animtf', 'animtf:cb', 'animtf:e', 'animtf:ei', 'animtf:eio', 'animtf:eo', 'animtf:l', 'ap', 'as', 'as:a', 'as:b',
			'as:c', 'as:fe', 'as:fs', 'as:s', 'b', 'b:a', 'bb', 'bd', 'bd+', 'bd:n', 'bdb', 'bdb+', 'bdb:n', 'bdbc', 'bdbc:t', 'bdbi',
			'bdbi:n', 'bdbk', 'bdbk:c', 'bdbli', 'bdbli:c', 'bdbli:n', 'bdblrs', 'bdbri', 'bdbri:c', 'bdbri:n', 'bdbrrs', 'bdbs',
			'bdbs:n', 'bdbw', 'bdc', 'bdc:t', 'bdci', 'bdci:c', 'bdci:n', 'bdcl', 'bdcl:c', 'bdcl:s', 'bdf', 'bdf:c', 'bdf:of', 'bdf:ow',
			'bdf:r', 'bdf:sc', 'bdf:sp', 'bdf:st', 'bdi', 'bdi:n', 'bdl', 'bdl+', 'bdl:n', 'bdlc', 'bdlc:t', 'bdlen', 'bdlen:a', 'bdli',
			'bdli:n', 'bdls', 'bdls:n', 'bdlw', 'bdr', 'bdr+', 'bdr:n', 'bdrc', 'bdrc:t', 'bdri', 'bdri:n', 'bdrs', 'bdrst', 'bdrst:n',
			'bdrw', 'bds', 'bds:db', 'bds:ds', 'bds:dt', 'bds:dtds', 'bds:dtdtds', 'bds:g', 'bds:h', 'bds:i', 'bds:n', 'bds:o', 'bds:r',
			'bds:s', 'bds:w', 'bdsp', 'bdt', 'bdt+', 'bdt:n', 'bdtc', 'bdtc:t', 'bdti', 'bdti:n', 'bdtli', 'bdtli:c', 'bdtli:n', 'bdtlrs',
			'bdtri', 'bdtri:c', 'bdtri:n', 'bdtrrs', 'bdts', 'bdts:n', 'bdtw', 'bdw', 'bfv', 'bfv:h', 'bfv:v', 'bg', 'bg+', 'bg:ie',
			'bg:n', 'bga', 'bga:f', 'bga:s', 'bgbk', 'bgbk:bb', 'bgbk:c', 'bgbk:eb', 'bgc', 'bgc:t', 'bgcp', 'bgcp:bb', 'bgcp:cb',
			'bgcp:nc', 'bgcp:pb', 'bgi', 'bgi:n', 'bgo', 'bgo:bb', 'bgo:cb', 'bgo:pb', 'bgp', 'bgpx', 'bgpy', 'bgr', 'bgr:n', 'bgr:rd',
			'bgr:sp', 'bgr:x', 'bgr:y', 'bgsz', 'bgsz:a', 'bgsz:ct', 'bgsz:cv', 'bl', 'br', 'bt', 'bxsh', 'bxsh:n', 'bxsh:r', 'bxsh:ra',
			'bxz', 'bxz:bb', 'bxz:cb', 'c', 'c:r', 'c:ra', 'cl', 'cl:b', 'cl:l', 'cl:n', 'cl:r', 'cm', 'cnt', 'cnt:a', 'cnt:c', 'cnt:cq',
			'cnt:cs', 'cnt:n', 'cnt:ncq', 'cnt:noq', 'cnt:oq', 'coi', 'colm', 'colmc', 'colmf', 'colmg', 'colmr', 'colmrc', 'colmrs',
			'colmrw', 'colms', 'colmw', 'cor', 'cp', 'cp:a', 'cp:r', 'cps', 'cps:b', 'cps:t', 'ct', 'ct:a', 'ct:c', 'ct:cq', 'ct:cs',
			'ct:n', 'ct:ncq', 'ct:noq', 'ct:oq', 'cur', 'cur:a', 'cur:c', 'cur:d', 'cur:ha', 'cur:he', 'cur:m', 'cur:p', 'cur:t', 'd',
			'd:b', 'd:cp', 'd:f', 'd:i', 'd:ib', 'd:ib+', 'd:if', 'd:itb', 'd:li', 'd:n', 'd:rb', 'd:rbb', 'd:rbbg', 'd:rbt', 'd:rbtg',
			'd:ri', 'd:tb', 'd:tbc', 'd:tbcl', 'd:tbclg', 'd:tbcp', 'd:tbfg', 'd:tbhg', 'd:tbr', 'd:tbrg', 'ec', 'ec:h', 'ec:s', 'f',
			'f+', 'fef', 'fef:eb', 'fef:eg', 'fef:n', 'fef:o', 'fem', 'femp', 'femp:a', 'femp:b', 'fems', 'fems:ac', 'fems:c', 'fems:ds',
			'fems:dt', 'fems:n', 'ff', 'ff:a', 'ff:c', 'ff:f', 'ff:m', 'ff:s', 'ff:ss', 'ff:t', 'ff:v', 'fl', 'fl:l', 'fl:n', 'fl:r',
			'fs', 'fs:i', 'fs:n', 'fs:o', 'fsm', 'fsm:a', 'fsm:aw', 'fsm:n', 'fst', 'fst:c', 'fst:e', 'fst:ec', 'fst:ee', 'fst:n',
			'fst:sc', 'fst:se', 'fst:uc', 'fst:ue', 'fv', 'fv:n', 'fv:sc', 'fw', 'fw:b', 'fw:br', 'fw:lr', 'fw:n', 'fx', 'fxb', 'fxd',
			'fxd:c', 'fxd:cr', 'fxd:r', 'fxd:rr', 'fxf', 'fxg', 'fxsh', 'fxw', 'fxw:n', 'fxw:w', 'fxw:wr', 'fz', 'fza', 'fza:n', 'h',
			'h:a', 'jc', 'jc:c', 'jc:fe', 'jc:fs', 'jc:sa', 'jc:sb', 'l', 'l:a', 'lg', 'lh', 'lis', 'lis:n', 'lisi', 'lisi:n', 'lisp',
			'lisp:i', 'lisp:o', 'list', 'list:c', 'list:d', 'list:dc', 'list:dclz', 'list:lr', 'list:n', 'list:s', 'list:ur', 'lts',
			'lts-n', 'm', 'm:a', 'mah', 'mah:n', 'mar', 'maw', 'maw:n', 'mb', 'mb:a', 'mih', 'mir', 'miw', 'ml', 'ml:a', 'mr', 'mr:a',
			'mt', 'mt:a', 'ol', 'ol:n', 'olc', 'olc:i', 'olo', 'ols', 'ols:db', 'ols:ds', 'ols:dt', 'ols:g', 'ols:i', 'ols:n', 'ols:o',
			'ols:r', 'ols:s', 'olw', 'olw:m', 'olw:tc', 'olw:tn', 'op', 'op+', 'op:ie', 'op:ms', 'ord', 'ori', 'ori:l', 'ori:p', 'orp',
			'ov', 'ov:a', 'ov:h', 'ov:s', 'ov:v', 'ovs', 'ovs:a', 'ovs:m', 'ovs:mq', 'ovs:p', 'ovs:s', 'ovx', 'ovx:a', 'ovx:h', 'ovx:s',
			'ovx:v', 'ovy', 'ovy:a', 'ovy:h', 'ovy:s', 'ovy:v', 'p', 'pb', 'pgba', 'pgba:al', 'pgba:au', 'pgba:l', 'pgba:r', 'pgbb',
			'pgbb:al', 'pgbb:au', 'pgbb:l', 'pgbb:r', 'pgbi', 'pgbi:au', 'pgbi:av', 'pl', 'pos', 'pos:a', 'pos:f', 'pos:r', 'pos:s', 'pr',
			'pt', 'q', 'q:en', 'q:n', 'q:ru', 'r', 'r:a', 'rsz', 'rsz:b', 'rsz:h', 'rsz:n', 'rsz:v', 't', 't:a', 'ta', 'ta-lst', 'ta:c',
			'ta:j', 'ta:l', 'ta:r', 'tal:a', 'tal:c', 'tal:l', 'tal:r', 'tbl', 'tbl:a', 'tbl:f', 'td', 'td:l', 'td:n', 'td:o', 'td:u',
			'te', 'te:a', 'te:ac', 'te:b', 'te:c', 'te:ds', 'te:dt', 'te:n', 'th', 'th:a', 'th:f', 'th:m', 'th:t', 'ti', 'ti:-', 'tj',
			'tj:a', 'tj:d', 'tj:ic', 'tj:ii', 'tj:iw', 'tj:k', 'tj:t', 'to', 'to+', 'to:n', 'tov', 'tov:c', 'tov:e', 'tr', 'tr:n', 'trf',
			'trf:r', 'trf:rx', 'trf:ry', 'trf:rz', 'trf:sc', 'trf:sc3', 'trf:scx', 'trf:scy', 'trf:scz', 'trf:skx', 'trf:sky', 'trf:t',
			'trf:t3', 'trf:tx', 'trf:ty', 'trf:tz', 'trfo', 'trfs', 'trs', 'trsde', 'trsdu', 'trsp', 'trstf', 'tsh', 'tsh+', 'tsh:n',
			'tsh:r', 'tsh:ra', 'tt', 'tt:c', 'tt:l', 'tt:n', 'tt:u', 'tw', 'tw:n', 'tw:no', 'tw:s', 'tw:u', 'us', 'v', 'v:c', 'v:h',
			'v:v', 'va', 'va:b', 'va:bl', 'va:m', 'va:sub', 'va:sup', 'va:t', 'va:tb', 'va:tt', 'w', 'w:a', 'wfsm', 'wfsm:a', 'wfsm:n',
			'wfsm:s', 'wfsm:sa', 'whs', 'whs:n', 'whs:nw', 'whs:p', 'whs:pl', 'whs:pw', 'whsc', 'whsc:ba', 'whsc:bs', 'whsc:k', 'whsc:l',
			'whsc:n', 'wm', 'wm:btl', 'wm:btr', 'wm:lrb', 'wm:lrt', 'wm:rlb', 'wm:rlt', 'wm:tbl', 'wm:tbr', 'wob', 'wob:ba', 'wob:k',
			'wob:n', 'wos', 'wow', 'wow:b', 'wow:n', 'wow:nm', 'wow:s', 'wow:u', 'z', 'z:a', 'zm', 'zoo',
		]],
		['Zen HTML', [
			'!', '!!!', '!!!4s', '!!!4t', '!!!xs', '!!!xt', '!!!xxs', 'a', 'a:link', 'a:mail', 'a:tel', 'abbr', 'acr', 'acronym', 'adr',
			'area', 'area:c', 'area:d', 'area:p', 'area:r', 'art', 'audio', 'b', 'base', 'basefont', 'bdo', 'bdo:l', 'bdo:r', 'bq', 'br',
			'btn', 'btn:b', 'btn:d', 'btn:r', 'btn:s', 'button:d', 'button:disabled', 'button:r', 'button:reset', 'button:s',
			'button:submit', 'c', 'cap', 'cc:ie', 'cc:ie6', 'cc:noie', 'cmd', 'col', 'colg', 'colg+', 'colgroup+', 'command', 'datag',
			'datal', 'det', 'div', 'dl+', 'dlg', 'doc', 'doc4', 'emb', 'embed', 'fieldset:d', 'fieldset:disabled', 'fig', 'figc', 'form',
			'form:get', 'form:post', 'frame', 'fset', 'fset:d', 'fst', 'fst:d', 'ftr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hdr', 'head',
			'header', 'hr', 'html:5', 'i', 'ifr', 'iframe', 'img', 'img:s', 'img:sizes', 'img:srcset', 'img:z', 'inp', 'input', 'input:b',
			'input:button', 'input:c', 'input:checkbox', 'input:color', 'input:date', 'input:datetime', 'input:datetime-local',
			'input:email', 'input:f', 'input:file', 'input:h', 'input:hidden', 'input:i', 'input:image', 'input:month', 'input:number',
			'input:p', 'input:password', 'input:r', 'input:radio', 'input:range', 'input:reset', 'input:s', 'input:search',
			'input:submit', 'input:t', 'input:tel', 'input:text', 'input:time', 'input:url', 'input:week', 'isindex', 'keygen', 'kg',
			'label', 'leg', 'li', 'link', 'link:atom', 'link:css', 'link:favicon', 'link:im', 'link:import', 'link:print', 'link:rss',
			'link:touch', 'map', 'map+', 'marquee', 'menu:c', 'menu:context', 'menu:t', 'menu:toolbar', 'meta', 'meta:compat',
			'meta:edge', 'meta:redirect', 'meta:utf', 'meta:vp', 'meta:win', 'mn', 'obj', 'object', 'ol', 'ol+', 'opt', 'optg', 'optg+',
			'optgroup+', 'option', 'out', 'p', 'param', 'pic', 'pic+', 'picture', 'prog', 'ri:a', 'ri:art', 'ri:d', 'ri:dpr', 'ri:t',
			'ri:type', 'ri:v', 'ri:viewport', 'script', 'script:src', 'sect', 'select', 'select+', 'select:d', 'select:disabled',
			'source:media', 'source:media:sizes', 'source:media:type', 'source:sizes', 'source:sizes:type', 'source:src', 'source:srcset',
			'source:type', 'span', 'src', 'src:m', 'src:mt', 'src:mz', 'src:s', 'src:sc', 'src:t', 'src:z', 'src:zt', 'str', 'style',
			'table', 'table+', 'tarea', 'td', 'tem', 'textarea', 'title', 'tr+', 'ul', 'ul+', 'video',
		]],
		['Zen XSL', [
			'!!!', 'ap', 'api', 'attr', 'attrs', 'call', 'ch', 'choose', 'co', 'com', 'cp', 'each', 'elem', 'fall', 'for', 'if', 'imp',
			'inc', 'key', 'msg', 'nam', 'num', 'ot', 'par', 'pare', 'pres', 'proc', 'sort', 'strip', 'tex', 'tm', 'tmatch', 'tn', 'tname',
			'val', 'var', 'vare', 'wh', 'xsl', 'xsl:when',
		]],
	],
	// orig-dg/settings-live-templates-allrows-0261.txt: 5 groups, 300 templates.
	database: [
		['SQL', [
			'col', 'del', 'first', 'ins', 'joinab', 'lim', 'sel', 'selc', 'selw', 'tab', 'top', 'toprow', 'upd', 'view',
		]],
		['HTML/XML', [
			'CD', 'T',
		]],
		['xsl', [
			'ai', 'an', 'ats', 'atsm', 'cos', 'ctn', 'ctnwp', 'cwt', 'cwto', 'fe', 'it', 'kn', 'o', 'pn', 'tm', 'tmm', 'tn', 'tt', 'vn',
			'vns', 'vos', 'wp', 'wpn', 'wt',
		]],
		['Zen HTML', [
			'!', '!!!', '!!!4s', '!!!4t', '!!!xs', '!!!xt', '!!!xxs', 'a', 'a:link', 'a:mail', 'a:tel', 'abbr', 'acr', 'acronym', 'adr',
			'area', 'area:c', 'area:d', 'area:p', 'area:r', 'art', 'audio', 'b', 'base', 'basefont', 'bdo', 'bdo:l', 'bdo:r', 'bq', 'br',
			'btn', 'btn:b', 'btn:d', 'btn:r', 'btn:s', 'button:d', 'button:disabled', 'button:r', 'button:reset', 'button:s',
			'button:submit', 'c', 'cap', 'cc:ie', 'cc:ie6', 'cc:noie', 'cmd', 'col', 'colg', 'colg+', 'colgroup+', 'command', 'datag',
			'datal', 'det', 'div', 'dl+', 'dlg', 'doc', 'doc4', 'emb', 'embed', 'fieldset:d', 'fieldset:disabled', 'fig', 'figc', 'form',
			'form:get', 'form:post', 'frame', 'fset', 'fset:d', 'fst', 'fst:d', 'ftr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hdr', 'head',
			'header', 'hr', 'html:5', 'i', 'ifr', 'iframe', 'img', 'img:s', 'img:sizes', 'img:srcset', 'img:z', 'inp', 'input', 'input:b',
			'input:button', 'input:c', 'input:checkbox', 'input:color', 'input:date', 'input:datetime', 'input:datetime-local',
			'input:email', 'input:f', 'input:file', 'input:h', 'input:hidden', 'input:i', 'input:image', 'input:month', 'input:number',
			'input:p', 'input:password', 'input:r', 'input:radio', 'input:range', 'input:reset', 'input:s', 'input:search',
			'input:submit', 'input:t', 'input:tel', 'input:text', 'input:time', 'input:url', 'input:week', 'isindex', 'keygen', 'kg',
			'label', 'leg', 'li', 'link', 'link:atom', 'link:css', 'link:favicon', 'link:im', 'link:import', 'link:print', 'link:rss',
			'link:touch', 'map', 'map+', 'marquee', 'menu:c', 'menu:context', 'menu:t', 'menu:toolbar', 'meta', 'meta:compat',
			'meta:edge', 'meta:redirect', 'meta:utf', 'meta:vp', 'meta:win', 'mn', 'obj', 'object', 'ol', 'ol+', 'opt', 'optg', 'optg+',
			'optgroup+', 'option', 'out', 'p', 'param', 'pic', 'pic+', 'picture', 'prog', 'ri:a', 'ri:art', 'ri:d', 'ri:dpr', 'ri:t',
			'ri:type', 'ri:v', 'ri:viewport', 'script', 'script:src', 'sect', 'select', 'select+', 'select:d', 'select:disabled',
			'source:media', 'source:media:sizes', 'source:media:type', 'source:sizes', 'source:sizes:type', 'source:src', 'source:srcset',
			'source:type', 'span', 'src', 'src:m', 'src:mt', 'src:mz', 'src:s', 'src:sc', 'src:t', 'src:z', 'src:zt', 'str', 'style',
			'table', 'table+', 'tarea', 'td', 'tem', 'textarea', 'title', 'tr+', 'ul', 'ul+', 'video',
		]],
		['Zen XSL', [
			'!!!', 'ap', 'api', 'attr', 'attrs', 'call', 'ch', 'choose', 'co', 'com', 'cp', 'each', 'elem', 'fall', 'for', 'if', 'imp',
			'inc', 'key', 'msg', 'nam', 'num', 'ot', 'par', 'pare', 'pres', 'proc', 'sort', 'strip', 'tex', 'tm', 'tmatch', 'tn', 'tname',
			'val', 'var', 'vare', 'wh', 'xsl', 'xsl:when',
		]],
	],
};
// ----- What the page works with (rocketbrain.liveTemplates.describe of src/live-templates)

export interface LiveTemplateVariable { name: string; expression: string; default: string; skip: boolean }
export interface LiveTemplateItem {
	group: string; abbreviation: string; description: string; text: string; variables: LiveTemplateVariable[]; contexts: string[];
	reformat: boolean; staticImport: boolean; shorten: boolean; expandWith: string; isOn?: boolean;
	// The built-in template it is or was made from, as "group/abbreviation".
	of?: string;
}
export interface LiveTemplatePlace { id?: string; label: string; off?: boolean; children?: readonly LiveTemplatePlace[] }
export interface LiveTemplatesDescription {
	templates: LiveTemplateItem[]; groups: string[]; expandWith: string; builtins: LiveTemplateItem[]; contexts: Record<'java' | 'database', readonly LiveTemplatePlace[]>;
	functions: { label: string; off: boolean }[];
	// Templates of the older settings are among them; a page that writes takes them over.
	hasOlder: boolean;
}
export type LiveTemplateEntry = LiveTemplateItem & { id: string; isOn: boolean };
export const liveTemplatesKey = 'rocketbrain.liveTemplates';

const liveTemplateKey = (item: { group: string; abbreviation: string }) => `${item.group}/${item.abbreviation}`;
/** The names between dollar signs, in their order; not where the caret ends or what is surrounded. */
export const liveTemplateNames = (text: string): string[] => [...new Set([...text.matchAll(/\$([\p{L}\p{N}_]*)\$/gu)].map(match => match[1]))].filter(name => name && name !== 'END' && name !== 'SELECTION');
/** The variables of a template: those it had, in their order, then the new ones of its text. */
export function liveTemplateVariables(item: { text: string; variables: readonly LiveTemplateVariable[] }): LiveTemplateVariable[] {
	const names = liveTemplateNames(item.text);
	return [...item.variables.filter(variable => names.includes(variable.name)), ...names.filter(name => !item.variables.some(variable => variable.name === name)).map(name => ({ name, expression: '', default: '', skip: false }))];
}
/** A template as the setting keeps it: only what isn't usual. */
function writtenLiveTemplate(item: LiveTemplateItem) {
	const variables = liveTemplateVariables(item);
	return {
		group: item.group, abbreviation: item.abbreviation, ...(item.description && { description: item.description }), text: item.text, contexts: item.contexts, ...(variables.length > 0 && { variables }),
		...(!item.reformat && { reformat: false }), ...(item.staticImport && { staticImport: true }), ...(!item.shorten && { shorten: false }), ...(item.expandWith !== 'default' && { expandWith: item.expandWith }),
	};
}

/** The templates while they are edited. saved: the setting they were read from. */
export class LiveTemplatesModel {
	// groups: those without a template. One that loses its last template is gone.
	rows: LiveTemplateEntry[]; groups: string[]; expandWith: string;
	private count = 0; private readonly start: string; private readonly originals: Map<string, LiveTemplateItem>;
	constructor(readonly about: LiveTemplatesDescription, private readonly saved: unknown) {
		this.originals = new Map(about.builtins.map(item => [item.of!, item]));
		this.rows = about.templates.map(item => this.entry(item)); this.expandWith = about.expandWith; this.groups = about.groups.filter(group => !this.rows.some(row => row.group === group)); this.start = JSON.stringify(this.written());
	}
	private entry(item: LiveTemplateItem): LiveTemplateEntry { return { ...item, variables: item.variables.map(variable => ({ ...variable })), contexts: item.contexts.slice(), isOn: item.isOn !== false, id: `template ${++this.count}` }; }
	/** A template of one's own. */
	add(item: Partial<LiveTemplateItem> & { group: string }): LiveTemplateEntry {
		const entry = this.entry({ abbreviation: '<abbreviation>', description: '', text: '', variables: [], contexts: [], reformat: false, staticImport: false, shorten: true, expandWith: 'default', ...item, of: undefined }); this.rows.push(entry); return entry;
	}
	isChanged(entry: LiveTemplateEntry): boolean { const first = entry.of && this.originals.get(entry.of); return !first || JSON.stringify(writtenLiveTemplate(first)) !== JSON.stringify(writtenLiveTemplate(entry)); }
	isRestorable(entry: LiveTemplateEntry): boolean { return Boolean(entry.of) && this.isChanged(entry); }
	restore(entry: LiveTemplateEntry) { const { id, isOn } = entry, first = this.originals.get(entry.of!); if (first) Object.assign(entry, this.entry(first), { id, isOn }); }
	/** The built-in ones that were taken out. */
	get removed(): LiveTemplateItem[] { const left = new Set(this.rows.map(row => row.of)); return this.about.builtins.filter(item => !left.has(item.of)); }
	restoreRemoved(): LiveTemplateEntry[] { const back = this.removed.map(item => this.entry(item)); this.rows.push(...back); return back; }
	private written() {
		const used = new Set(this.rows.map(row => row.group)), usual = new Set(this.about.builtins.map(item => item.group)), templates = this.rows.filter(row => this.isChanged(row)).map(row => ({ ...(row.of && { of: row.of }), ...writtenLiveTemplate(row) }));
		const removed = this.removed.map(item => item.of!), off = this.rows.filter(row => !row.isOn).map(liveTemplateKey).sort(), groups = this.groups.filter(group => !used.has(group) && !usual.has(group));
		return { ...(this.expandWith !== 'tab' && { expandWith: this.expandWith }), ...(templates.length > 0 && { templates }), ...(removed.length > 0 && { removed }), ...(off.length > 0 && { off }), ...(groups.length > 0 && { groups }) };
	}
	/** The setting that says what is here; what was saved when nothing differs. */
	value(): unknown {
		const value = this.written(); if (JSON.stringify(value) === this.start) return this.saved;
		const taken = this.about.hasOlder || (this.saved as { taken?: boolean } | undefined)?.taken === true;
		return taken ? { taken: true, ...value } : Object.keys(value).length ? value : undefined;
	}
	/** Why it can't be saved. src/live-templates/catalog.js leaves out templates that break these rules. */
	problem(): string | undefined {
		const seen = new Set<string>();
		for (const row of this.rows) {
			if (!row.abbreviation.trim()) return `Give every template of the group '${row.group}' an abbreviation.`;
			if (!/^[^\s$\0]{1,60}$/u.test(row.abbreviation)) return `'${row.abbreviation}' can't be an abbreviation: it holds a blank or a dollar sign, or is too long.`;
			if (!row.text) return `Write the text of the template '${row.abbreviation}'.`;
			if (row.text.length > 20000) return `The text of the template '${row.abbreviation}' is too long.`;
			if (seen.has(liveTemplateKey(row))) return `There are two templates '${row.abbreviation}' in the group '${row.group}'.`;
			seen.add(liveTemplateKey(row));
		}
		return undefined;
	}
}

// ----- Where a template applies

type LiveTemplatePlaceState = 'on' | 'some' | 'off';
export function liveTemplatePlaceState(node: LiveTemplatePlace, contexts: ReadonlySet<string>, above = false): LiveTemplatePlaceState {
	if (above || node.id !== undefined && contexts.has(node.id)) return 'on';
	const states = (node.children ?? []).map(child => liveTemplatePlaceState(child, contexts));
	return states.length && states.every(state => state === 'on') ? 'on' : states.some(state => state !== 'off') ? 'some' : 'off';
}
const liveTemplatePlaceIds = (node: LiveTemplatePlace): string[] => [...(node.id === undefined ? [] : [node.id]), ...(node.children ?? []).flatMap(liveTemplatePlaceIds)];
/** Turns one place on or off. path: from the top of the tree down to it. */
export function toggledLiveTemplatePlace(contexts: readonly string[], path: readonly LiveTemplatePlace[], isOn: boolean): string[] {
	const next = new Set(contexts), node = path[path.length - 1], inside = liveTemplatePlaceIds(node);
	if (isOn) { for (const id of inside) next.delete(id); if (node.id !== undefined) next.add(node.id); return [...next]; }
	// A whole that loses a part becomes its parts.
	for (const whole of path.slice(0, -1)) if (whole.id !== undefined && next.delete(whole.id)) for (const child of whole.children ?? []) if (child.id !== undefined) next.add(child.id);
	for (const id of inside) next.delete(id);
	return [...next];
}
// The order in which the original names the places of Java; the others follow the tree.
const liveTemplatePlaceOrder = ['java.statement', 'java.consumer', 'java.expression', 'java.declaration', 'sql.query:MongoDB', 'sql.query:Redis', 'sql.query:Couchbase Analytics'];
/** "statement", "apache Derby", but "IBM Db2" and "SQLite" as they are. */
const uncapital = (label: string) => /^\p{Lu}{2}/u.test(label) ? label : label.slice(0, 1).toLowerCase() + label.slice(1);
/** "Applicable in Java: statement, expression.": the places by the name of what they belong to; empty when there is none. */
export function liveTemplatePlaces(nodes: readonly LiveTemplatePlace[], chosen: readonly string[]): string {
	const contexts = new Set(chosen), groups = new Map<string, string[]>(), order = (node: LiveTemplatePlace) => { const at = liveTemplatePlaceOrder.indexOf(node.id ?? ''); return at < 0 ? liveTemplatePlaceOrder.length : at; };
	const say = (group: string, label: string) => { const labels = groups.get(group) ?? []; groups.set(group, labels); if (!labels.includes(label)) labels.push(label); };
	const walk = (list: readonly LiveTemplatePlace[], parent: LiveTemplatePlace | undefined, above: boolean) => {
		// What stands in one place is said before what stands below it.
		const sorted = [...list].sort((a, b) => order(a) - order(b)), below: (() => void)[] = [];
		for (const node of sorted) {
			const isOn = above || node.id !== undefined && contexts.has(node.id);
			// "Other" is the language itself; the engines are named below the queries, or where one was chosen alone.
			if (isOn && node.label === 'Other' && parent) { if (!above) say('', parent.label); continue; }
			if (isOn && !(above && node.id?.includes(':') && !node.id.startsWith('sql.query:') && !contexts.has(node.id))) say(parent?.label ?? '', parent ? uncapital(node.label) : node.label);
			below.push(() => walk(node.children ?? [], node, isOn));
		}
		for (const go of below) go();
	};
	walk(nodes, undefined, false);
	if (!groups.size) return '';
	const own = groups.get(''), parts = [...(own ? [own.join(', ')] : []), ...[...groups].filter(([group]) => group).map(([group, labels]) => `${group}: ${labels.join(', ')}`)], sentence = `Applicable in ${parts.join('; ')}`;
	return sentence.length > 100 ? `${sentence.slice(0, 100)}...` : `${sentence}.`;
}

// ----- The tree

export interface LiveTemplateFolder { path: string; name: string; children: LiveTemplateNode[]; isRecorded: boolean }
export type LiveTemplateNode = LiveTemplateFolder | { entry: LiveTemplateEntry } | { label: string };
const liveTemplateName = (node: LiveTemplateNode) => 'path' in node ? node.name : 'entry' in node ? node.entry.abbreviation : node.label;
/** The groups as the originals list them, with Rocketbrain's templates in the places of those it has, and one's own between them. */
export function liveTemplateFolders(mode: 'java' | 'database', model: LiveTemplatesModel | undefined): LiveTemplateFolder[] {
	const builtins = new Set(model?.about.builtins.map(item => item.of) ?? []), rows = model?.rows ?? [], placed = new Set<LiveTemplateEntry>();
	const folder = (path: string, list: readonly LiveTemplateRow[]): LiveTemplateFolder => ({ path, name: path.split('//').at(-1)!, isRecorded: true, children: list.flatMap((row): LiveTemplateNode[] => {
		if (typeof row !== 'string') return [folder(`${path}//${row[0]}`, row[1])];
		const key = `${path}/${row}`; if (!builtins.has(key)) return [{ label: row }];
		const entry = rows.find(item => item.of === key && liveTemplateKey(item) === key); if (!entry) return []; placed.add(entry); return [{ entry }];
	}) });
	const folders = liveTemplateGroups[mode].map(([name, list]) => folder(name, list)), known = new Set(folders.map(item => item.path));
	// The templates of the other product's language stay out of sight.
	const others = new Set((model?.about.builtins ?? []).map(item => item.group.split('//')[0]).filter(name => !known.has(name)));
	// By name, the groups before the templates, and what begins with a sign before both.
	const rank = (node: LiveTemplateNode) => /^[^\p{L}\p{N}]/u.test(liveTemplateName(node)) ? 0 : 'path' in node ? 1 : 2;
	const insert = (list: LiveTemplateNode[], node: LiveTemplateNode, from = 0) => {
		const name = liveTemplateName(node).toLowerCase(), own = rank(node); let at = from;
		while (at < list.length && (rank(list[at]) < own || rank(list[at]) === own && liveTemplateName(list[at]).toLowerCase() <= name)) at++;
		list.splice(at, 0, node);
	};
	const find = (path: string): LiveTemplateFolder | undefined => {
		const parts = path.split('//'); if (others.has(parts[0])) return undefined;
		let list: LiveTemplateNode[] = folders, found: LiveTemplateFolder | undefined;
		for (const [at, name] of parts.entries()) {
			const whole = parts.slice(0, at + 1).join('//'); let next = list.find((item): item is LiveTemplateFolder => 'path' in item && item.path === whole);
			// DataGrip lists SQL before the others.
			if (!next) { next = { path: whole, name, isRecorded: false, children: [] }; insert(list, next, !at && mode === 'database' ? 1 : 0); }
			found = next; list = next.children;
		}
		return found;
	};
	for (const path of model?.groups ?? []) find(path);
	for (const entry of rows) if (!placed.has(entry)) { const list = find(entry.group)?.children; if (list) insert(list, { entry }); }
	return folders;
}
const liveTemplatesIn = (node: LiveTemplateNode): LiveTemplateEntry[] => 'path' in node ? node.children.flatMap(liveTemplatesIn) : 'entry' in node ? [node.entry] : [];
const isOwnLiveTemplateNode = (node: LiveTemplateNode): boolean => 'path' in node ? !node.isRecorded && node.children.every(isOwnLiveTemplateNode) : 'entry' in node;

export interface LiveTemplatesState { selected?: string; open: Set<string>; scroll: number; boxes?: number; model?: LiveTemplatesModel; copied?: LiveTemplateItem }
export interface LiveTemplatesContext {
	mode: 'java' | 'database';
	// False while a policy sets the templates.
	usable: boolean;
	// The setting as it is staged or saved, and the place to stage a change.
	value(): unknown;
	stage(next: unknown): void;
	load(setting: unknown): Promise<LiveTemplatesDescription | undefined>;
	// Menus, lists and windows go over everything else.
	dialogs: GitDialogHost;
	// Kept while the page is drawn again: the templates as they are edited, the chosen row, the open groups, the tree's scroll position and
	// the number of option boxes the part under the tree last made room for.
	state: LiveTemplatesState;
}

// ----- The windows and lists over the page

/** The functions under an expression; what is written there narrows them. Answers how to close it. */
function showLiveTemplateFunctions(root: HTMLElement, input: HTMLInputElement, functions: LiveTemplatesDescription['functions'], typed: string, done: () => void): () => void {
	const document = root.ownerDocument, view = document.defaultView!, popup = gitPart(document, 'div', 'rb-live-templates-functions'), place = input.parentElement!.getBoundingClientRect(), found = functions.filter(item => item.label.toLowerCase().startsWith(typed.trim().toLowerCase()));
	let chosen = found.findIndex(item => !item.off && item.label === input.value), isOver = !found.length; if (isOver) { done(); return () => undefined; }
	popup.setAttribute('role', 'listbox'); popup.setAttribute('aria-label', 'Functions');
	const close = () => { if (isOver) return; isOver = true; popup.remove(); input.removeEventListener('keydown', keys, true); document.removeEventListener('pointerdown', outside, true); done(); };
	const take = (index: number) => { const item = found[index]; if (!item || item.off) return; input.value = item.label; close(); input.dispatchEvent(new view.Event('change')); input.focus(); };
	const lines = found.map((item, index) => {
		const line = gitPart(document, 'div', 'rb-live-templates-function', item.label); line.setAttribute('role', 'option'); if (item.off) line.setAttribute('aria-disabled', 'true');
		line.addEventListener('mousedown', event => { event.preventDefault(); take(index); }); return line;
	});
	const show = () => { lines.forEach((line, index) => line.setAttribute('aria-selected', String(index === chosen))); lines[chosen]?.scrollIntoView({ block: 'nearest' }); };
	const step = (by: number) => { let next = chosen + by; while (found[next]?.off) next += by; if (found[next]) { chosen = next; show(); } };
	const keys = (event: KeyboardEvent) => {
		if (event.key === 'ArrowDown') step(1); else if (event.key === 'ArrowUp') step(-1); else if (event.key === 'Enter' && chosen >= 0) take(chosen); else if (event.key === 'Escape') close(); else return;
		event.preventDefault(); event.stopImmediatePropagation();
	};
	const outside = (event: Event) => { if (!popup.contains(event.target as Node) && !input.parentElement!.contains(event.target as Node)) close(); };
	popup.append(...lines); root.append(popup); popup.style.left = `${place.left}px`; popup.style.width = `${place.width}px`;
	popup.style.top = `${place.bottom + popup.offsetHeight <= view.innerHeight - 4 ? place.bottom : Math.max(4, place.top - popup.offsetHeight)}px`; show();
	input.addEventListener('keydown', keys, true); document.addEventListener('pointerdown', outside, true);
	return close;
}

/** Edit Variables…: a table with the variables in the order in which they are written. */
export function showLiveTemplateVariables(host: GitDialogHost, variables: readonly LiveTemplateVariable[], functions: LiveTemplatesDescription['functions']): Promise<LiveTemplateVariable[] | undefined> {
	const document = host.root.ownerDocument, rows = variables.map(item => ({ ...item })); let at = 0, closeList: (() => void) | undefined;
	return gitDialog<LiveTemplateVariable[]>(host, { title: 'Edit Template Variables', width: 642, height: 382, help: true }, (content, frame) => {
		const bar = gitPart(document, 'div', 'rb-live-templates-variable-tools'), table = gitPart(document, 'div', 'rb-live-templates-variable-table'), box = gitPart(document, 'div', 'rb-live-templates-variable-box');
		table.setAttribute('role', 'table'); table.setAttribute('aria-label', 'Template variables'); bar.setAttribute('role', 'toolbar');
		const lines = () => [...table.querySelectorAll<HTMLElement>('.rb-live-templates-variable-row')];
		const shift = (step: number) => { const [row] = rows.splice(at, 1); at += step; rows.splice(at, 0, row); draw(); lines()[at]?.querySelector('input')?.focus(); };
		const up = gitButton(document, 'arrow-up', 'Up', () => shift(-1)), down = gitButton(document, 'arrow-down', 'Down', () => shift(1)); bar.append(up, down);
		const mark = () => { up.disabled = at <= 0; down.disabled = at >= rows.length - 1; lines().forEach((line, index) => line.setAttribute('aria-selected', String(index === at))); };
		const openList = (input: HTMLInputElement, typed: string) => { closeList?.(); closeList = undefined; const close = showLiveTemplateFunctions(host.root, input, functions, typed, () => { closeList = undefined; }); if (host.root.querySelector('.rb-live-templates-functions')) closeList = close; };
		const cell = (...items: HTMLElement[]) => { const part = gitPart(document, 'span', 'rb-live-templates-variable-cell'); part.setAttribute('role', 'cell'); part.append(...items); return part; };
		const field = (row: LiveTemplateVariable, label: string, key: 'expression' | 'default') => {
			const input = gitPart(document, 'input', 'rb-live-templates-variable-input'); input.type = 'text'; input.value = row[key]; input.spellcheck = false; input.maxLength = 500; input.setAttribute('aria-label', `${label} ${row.name}`);
			for (const kind of ['input', 'change']) input.addEventListener(kind, () => { row[key] = input.value; }); return input;
		};
		const draw = () => {
			closeList?.(); const head = gitPart(document, 'div', 'rb-live-templates-variable-head'); head.setAttribute('role', 'row');
			head.append(...['Name', 'Expression', 'Default value', 'Skip if defined'].map(label => { const part = gitPart(document, 'span', 'rb-live-templates-variable-cell', label); part.setAttribute('role', 'columnheader'); return part; }));
			table.replaceChildren(head, ...rows.map((row, index) => {
				const line = gitPart(document, 'div', 'rb-live-templates-variable-row'), expression = field(row, 'Expression', 'expression'), skip = gitPart(document, 'input', ''), arrow = gitPart(document, 'button', 'rb-live-templates-variable-arrow codicon codicon-chevron-down');
				arrow.type = 'button'; arrow.tabIndex = -1; arrow.setAttribute('aria-label', `Functions ${row.name}`); skip.type = 'checkbox'; skip.checked = row.skip; skip.setAttribute('aria-label', `Skip if defined ${row.name}`); skip.addEventListener('change', () => { row.skip = skip.checked; });
				expression.addEventListener('input', () => openList(expression, expression.value)); expression.addEventListener('blur', () => closeList?.());
				expression.addEventListener('keydown', event => { if (event.key !== 'ArrowDown' || closeList) return; openList(expression, ''); event.preventDefault(); event.stopPropagation(); });
				arrow.addEventListener('mousedown', event => { event.preventDefault(); const isOpen = Boolean(closeList); closeList?.(); expression.focus(); if (!isOpen) openList(expression, ''); });
				line.setAttribute('role', 'row'); line.append(cell(gitPart(document, 'span', '', row.name)), cell(expression, arrow), cell(field(row, 'Default value', 'default')), cell(skip));
				for (const kind of ['focusin', 'mousedown']) line.addEventListener(kind, () => { at = index; mark(); }); return line;
			}));
			mark();
		};
		draw(); box.append(bar, table); content.append(box);
		return { focus: frame.accept, read: () => { closeList?.(); return rows; } };
	});
}

/** Create New Group, and Rename of a group. */
function askLiveTemplateGroup(host: GitDialogHost, title: string, taken: readonly string[], name = ''): Promise<string | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<string>(host, { title, width: 376, height: 185 }, (content, frame) => {
		const caption = gitPart(document, 'label', 'rb-live-templates-ask', 'Enter the new group name:'), input = gitInput(document, name, 'Enter the new group name:'), note = gitPart(document, 'div', 'rb-live-templates-ask-note', 'A group inside a group is written as "group//subgroup"');
		caption.append(input); content.append(caption, note);
		const wanted = () => input.value.split('//').map(part => part.trim()).join('//');
		const check = () => { const value = wanted(), isTaken = value !== name && taken.includes(value); frame.accept.disabled = isTaken || value.length > 100 || value.split('//').some(part => !part); frame.say(isTaken ? `There is a group '${value}' already.` : undefined); };
		input.addEventListener('input', check); check();
		return { focus: input, read: wanted };
	});
}

/** Change and Define: the places as a tree with check boxes. Every press counts at once. Answers how to close it. */
function showLiveTemplatePlaces(host: GitDialogHost, options: { mode: 'java' | 'database'; at: { x: number; y: number }; places: readonly LiveTemplatePlace[]; read(): readonly string[]; write(next: string[]): void; done(): void; back(): void }): () => void {
	const layer = host.root, document = layer.ownerDocument, view = document.defaultView!, popup = gitPart(document, 'div', 'rb-live-templates-contexts'), box = gitPart(document, 'div', 'rb-live-templates-context-tree');
	box.setAttribute('role', 'tree'); box.setAttribute('aria-label', 'Applicable contexts'); box.tabIndex = 0; popup.append(box);
	const top: LiveTemplatePlace = { label: 'Everywhere', children: options.places }, open = new Set<LiveTemplatePlace>([top]), now = () => new Set(options.read());
	type Row = { node: LiveTemplatePlace; path: LiveTemplatePlace[]; element: HTMLElement; isAbove: boolean };
	let rows: Row[] = [], selected = top, isOver = false;
	// Open down to what is chosen.
	const unfold = (node: LiveTemplatePlace): boolean => { const has = (node.children ?? []).map(unfold).some(Boolean); if (has) open.add(node); return has || node.id !== undefined && now().has(node.id); };
	unfold(top);
	const canTurn = (node: LiveTemplatePlace) => node === top || node.id !== undefined;
	const turn = (row: Row) => {
		if (!canTurn(row.node)) return; const contexts = now();
		if (row.node === top) {
			const kids = options.places.filter(child => child.id !== undefined), isAll = kids.every(child => contexts.has(child.id!));
			options.write(kids.reduce((next, child) => toggledLiveTemplatePlace(next, [child], !isAll), [...contexts]));
		} else options.write(toggledLiveTemplatePlace([...contexts], row.path.slice(1), liveTemplatePlaceState(row.node, contexts, row.isAbove) !== 'on'));
		draw();
	};
	const mark = () => { for (const row of rows) row.element.setAttribute('aria-selected', String(row.node === selected)); };
	const draw = () => {
		const scroll = box.scrollTop, contexts = now(); rows = [];
		const walk = (node: LiveTemplatePlace, above: LiveTemplatePlace[], isAbove: boolean) => {
			const line = gitPart(document, 'div', 'rb-live-templates-context'), kids = node.children ?? [], state = liveTemplatePlaceState(node, contexts, isAbove), row: Row = { node, path: [...above, node], element: line, isAbove };
			line.setAttribute('role', 'treeitem'); line.setAttribute('aria-level', String(above.length + 1)); line.setAttribute('aria-checked', state === 'on' ? 'true' : state === 'some' ? 'mixed' : 'false'); line.setAttribute('aria-label', node.label);
			line.style.paddingLeft = `${12 + 19 * above.length}px`; if (!canTurn(node)) line.setAttribute('aria-disabled', 'true'); if (kids.length) line.setAttribute('aria-expanded', String(open.has(node)));
			const sign = gitPart(document, 'span', `rb-live-templates-twisty${kids.length ? ` codicon codicon-chevron-${open.has(node) ? 'down' : 'right'}` : ''}`), check = gitPart(document, 'input', 'rb-live-templates-box');
			check.type = 'checkbox'; check.tabIndex = -1; check.checked = state === 'on'; check.indeterminate = state === 'some'; check.disabled = !canTurn(node); check.setAttribute('aria-label', node.label);
			sign.addEventListener('click', () => { if (!open.delete(node)) open.add(node); draw(); }); check.addEventListener('change', () => turn(row));
			line.addEventListener('mousedown', event => { event.preventDefault(); selected = node; mark(); box.focus(); }); line.append(sign, check, gitPart(document, 'span', '', node.label)); rows.push(row);
			if (open.has(node)) for (const child of kids) walk(child, row.path, node !== top && state === 'on' && (isAbove || node.id !== undefined && contexts.has(node.id)));
		};
		walk(top, [], false); box.replaceChildren(...rows.map(row => row.element)); mark(); box.scrollTop = scroll;
	};
	const go = (at: number) => { const row = rows[Math.max(0, Math.min(rows.length - 1, at))]; selected = row.node; mark(); row.element.scrollIntoView?.({ block: 'nearest' }); };
	box.addEventListener('keydown', event => {
		const at = rows.findIndex(row => row.node === selected), row = rows[at], isOpen = row && open.has(row.node), hasKids = Boolean(row?.node.children?.length);
		if (event.key === 'Escape') close(); else if (event.key === 'ArrowDown') go(at + 1); else if (event.key === 'ArrowUp') go(at - 1); else if (event.key === 'Home') go(0); else if (event.key === 'End') go(rows.length - 1);
		else if (event.key === 'ArrowRight' && row) { if (hasKids && !isOpen) { open.add(row.node); draw(); } else if (hasKids) go(at + 1); }
		else if (event.key === 'ArrowLeft' && row) { if (hasKids && isOpen) { open.delete(row.node); draw(); } else go(rows.findIndex(other => other.node === row.path[row.path.length - 2])); }
		else if (event.key === ' ' && row) turn(row); else return;
		event.preventDefault(); event.stopPropagation();
	});
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	const close = (isBack = true) => { if (isOver) return; isOver = true; popup.remove(); document.removeEventListener('pointerdown', outside, true); options.done(); if (isBack) options.back(); };
	const width = options.mode === 'java' ? 540 : 326, height = Math.min(500, view.innerHeight - 8); layer.append(popup); draw(); popup.style.width = `${width}px`; popup.style.height = `${height}px`;
	popup.style.left = `${Math.max(4, Math.min(options.at.x, view.innerWidth - width - 4))}px`; popup.style.top = `${Math.max(4, Math.min(options.at.y, view.innerHeight - 4 - height))}px`;
	document.addEventListener('pointerdown', outside, true); box.focus(); endWithFocus(popup, () => close(false), options.back);
	const first = rows.find(row => row.node.id !== undefined && now().has(row.node.id)); if (first) { selected = first.node; mark(); first.element.scrollIntoView?.({ block: 'center' }); }
	return close;
}

// ----- The page

// The option boxes of a selected template: a Java template has three in IntelliJ IDEA (-sout-0261), a Groovy template and one that
// applies nowhere two (-groovy-0261, pages-0324/dup3.png) and DataGrip's SQL template one (-col-0261).
type LiveTemplateOption = 'reformat' | 'staticImport' | 'shorten';
const liveTemplateOptionNames: Record<LiveTemplateOption, string> = { reformat: 'Reformat according to style', staticImport: 'Use static import if possible', shorten: 'Shorten FQ names' };
const liveTemplateOptions = (mode: 'java' | 'database', isJava: boolean): readonly LiveTemplateOption[] =>
	isJava ? ['reformat', 'staticImport', 'shorten'] : mode === 'database' ? ['reformat'] : ['reformat', 'shorten'];
const liveTemplateExpandKeys: readonly (readonly [string, string])[] = [['space', 'Space'], ['tab', 'Tab'], ['enter', 'Enter']];

export function createLiveTemplates(host: any, ctx: LiveTemplatesContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const { state } = ctx;
	let closeChild: (() => void) | undefined, isGone = false;
	const can = () => ctx.usable && Boolean(state.model);
	const save = () => { if (state.model) ctx.stage(state.model.value()); };
	const choice = (value: string, label: string, isOff = false) => { const option = element('option', ''); option.value = value; option.textContent = label; option.disabled = isOff; return option; };

	// The default key over the list. A key of one's own choice isn't there yet.
	const defaultRow = element('label', 'rb-settings-field rb-settings-punctuated rb-live-templates-default'); defaultRow.dataset.kind = 'select';
	const defaultName = element('span', 'rb-settings-field-name'); defaultName.textContent = 'By default expand with';
	const defaultKey = element('select', 'rb-clone-select'); defaultKey.setAttribute('aria-label', 'By default expand with');
	defaultKey.append(...liveTemplateExpandKeys.map(([value, label]) => choice(value, label)), choice('custom', 'Custom…', true));
	defaultKey.addEventListener('change', () => { if (!can()) return; state.model!.expandWith = defaultKey.value; save(); showDetails(); });
	defaultRow.append(defaultName, defaultKey);

	const root = element('div', `rb-live-templates rb-live-templates-${ctx.mode}`);
	const list = element('div', 'rb-live-templates-list');
	const tools = element('div', 'rb-settings-list-tools'); tools.setAttribute('role', 'toolbar');
	const tool = (label: string, icon: string, press: () => void) => {
		const button = element('button', `rb-file-colors-tool codicon codicon-${icon}`); button.type = 'button';
		button.title = label; button.setAttribute('aria-label', label); button.disabled = true; button.addEventListener('click', press); tools.append(button); return button;
	};
	const addTool = tool('Add', 'add', () => openAdd()), removeTool = tool('Remove', 'remove', () => remove()), copyTool = tool('Duplicate', 'copy', () => duplicate());
	const restoreTool = tool('Restore deleted default templates', 'discard', () => { if (!can()) return; const [first] = state.model!.restoreRemoved(); if (first) show(first.id, first.group); });
	const tree = element('div', 'rb-live-templates-tree'); tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Live templates');
	tree.tabIndex = 0;
	list.append(tools, tree);
	// The originals split the page with a 7 px divider; the part under it is as tall as the selected template's options need.
	const divider = element('div', 'rb-live-templates-divider');
	const lower = element('div', 'rb-live-templates-lower');
	root.append(list, divider, lower);

	// Under the divider: a note while no template is selected, or the selected template.
	const empty = element('div', 'rb-live-templates-empty'); empty.textContent = 'No template is selected';
	const editor = element('div', 'rb-live-templates-editor');
	const field = (label: string, className: string, put: (entry: LiveTemplateEntry, value: string) => void) => {
		const name = element('label', 'rb-live-templates-label'); name.textContent = label;
		const input = element('input', `rb-live-templates-input ${className}`); input.type = 'text'; input.disabled = true; input.spellcheck = false;
		input.setAttribute('aria-label', label.replace(/:$/, ''));
		input.addEventListener('input', () => { const entry = current(); if (!entry || !can()) return; put(entry, input.value); save(); refreshRow(entry); });
		// The row takes its place by name once the field is left.
		input.addEventListener('change', () => { if (!isGone) { renderTree(); revealSelected(); } });
		return { name, input };
	};
	const abbreviation = field('Abbreviation:', 'rb-live-templates-abbreviation', (entry, value) => { entry.abbreviation = value; });
	const description = field('Description:', 'rb-live-templates-description', (entry, value) => { entry.description = value; });
	const names = element('div', 'rb-live-templates-names');
	names.append(abbreviation.name, abbreviation.input, description.name, description.input);
	const body = element('div', 'rb-live-templates-body');
	const left = element('div', 'rb-live-templates-left');
	const textName = element('span', 'rb-live-templates-label rb-live-templates-text-name'); textName.textContent = 'Template text:';
	// What is written stands over the same text with its words in their colours.
	const text = element('div', 'rb-live-templates-text'), shown = element('div', 'rb-live-templates-shown'), area = element('textarea', 'rb-live-templates-area');
	area.spellcheck = false; area.wrap = 'off'; area.setAttribute('aria-label', 'Template text'); shown.setAttribute('aria-hidden', 'true'); text.append(shown, area);
	const follow = () => { shown.scrollTop = area.scrollTop; shown.scrollLeft = area.scrollLeft; };
	const isJava = (entry: LiveTemplateEntry) => entry.contexts.some(id => id === 'java' || id.startsWith('java.'));
	const showText = (entry: LiveTemplateEntry | undefined) => {
		const areWords = entry !== undefined && isJava(entry);
		shown.replaceChildren(...area.value.split(/(\$[\p{L}\p{N}_]+\$|[\p{L}_][\p{L}\p{N}_]*)/u).filter(Boolean).map(part => {
			const piece = element('span', /^\$.+\$$/u.test(part) ? 'rb-live-templates-variable' : areWords && javaWords.has(part) ? 'rb-sql-preview-keyword' : ''); piece.textContent = part; return piece;
		}), element('br', '')); follow();
	};
	area.addEventListener('scroll', follow);
	area.addEventListener('input', () => { const entry = current(); showText(entry); if (!entry || !can()) return; entry.text = area.value; variables.disabled = !liveTemplateNames(entry.text).length; save(); refreshRow(entry); });
	area.addEventListener('keydown', event => {
		// The keys of an editor: Tab sets in, Enter keeps the indentation.
		if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.isComposing || area.readOnly || event.key !== 'Tab' && event.key !== 'Enter') return;
		const before = area.value.slice(0, area.selectionStart), line = before.slice(before.lastIndexOf('\n') + 1), typed = event.key === 'Tab' ? ' '.repeat(4 - line.length % 4) : `\n${/^[ \t]*/u.exec(line)![0]}`;
		event.preventDefault(); event.stopPropagation(); area.ownerDocument.execCommand('insertText', false, typed);
	});
	const applies = element('div', 'rb-live-templates-applies'), warning = element('span', 'rb-live-templates-warning codicon codicon-warning'), appliesText = element('span', 'rb-live-templates-sentence');
	warning.setAttribute('aria-hidden', 'true'); warning.hidden = true; applies.append(warning, appliesText);
	const change = element('span', 'rb-settings-link rb-live-templates-change'), changeText = element('span', ''), changeSign = element('span', 'codicon codicon-chevron-down'); changeSign.setAttribute('aria-hidden', 'true');
	change.append(changeText, changeSign); change.setAttribute('role', 'button'); change.setAttribute('aria-haspopup', 'tree');
	const openChange = () => { if (change.getAttribute('aria-disabled') === 'true') return; const box = change.getBoundingClientRect(); openPlaces({ x: box.left, y: box.bottom + 2 }); };
	change.addEventListener('click', openChange); change.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); openChange(); } });
	left.append(textName, text, applies, change);
	const right = element('div', 'rb-live-templates-right');
	const variables = element('button', 'rb-live-templates-variables'); variables.type = 'button'; variables.textContent = 'Edit Variables…';
	variables.disabled = true;
	variables.addEventListener('click', () => {
		const entry = current(); if (!entry || !can()) return;
		void showLiveTemplateVariables(ctx.dialogs, liveTemplateVariables(entry), state.model!.about.functions).then(answer => { if (!answer || isGone) return; entry.variables = answer; save(); refreshRow(entry); });
	});
	const options = element('div', 'rb-live-templates-options'); options.setAttribute('role', 'group'); options.setAttribute('aria-label', 'Options');
	right.append(variables, options);
	body.append(left, right);
	editor.append(names, body);

	// Rocketbrain's height for the part under the divider: the options' boxes at 25 px each over 189 px of the rest.
	const lowerHeight = (boxes: number) => { lower.style.height = `${189 + 25 * boxes}px`; };
	const showOptions = (entry: LiveTemplateEntry | undefined, group: string) => {
		const title = element('div', 'rb-live-templates-options-title');
		const titleText = element('span', ''); titleText.textContent = 'Options';
		title.append(titleText, element('span', 'rb-live-templates-options-line'));
		const expand = element('div', 'rb-live-templates-expand');
		const expandName = element('label', 'rb-live-templates-label'); expandName.textContent = 'Expand with';
		const expandWith = element('select', 'rb-live-templates-expand-with'); expandWith.disabled = !entry || !can();
		expandWith.setAttribute('aria-label', 'Expand with');
		const usual = liveTemplateExpandKeys.find(([value]) => value === (state.model?.expandWith ?? 'tab'))![1];
		expandWith.append(choice('default', `Default (${usual})`), ...liveTemplateExpandKeys.map(([value, label]) => choice(value, label)), choice('none', 'None')); expandWith.value = entry?.expandWith ?? 'default';
		expandWith.addEventListener('change', () => { if (!entry || !can()) return; entry.expandWith = expandWith.value; save(); refreshRow(entry); });
		expand.append(expandName, expandWith);
		options.replaceChildren(title, expand);
		const boxes = liveTemplateOptions(ctx.mode, entry ? isJava(entry) : group === 'Java');
		for (const key of boxes) {
			const label = liveTemplateOptionNames[key], row = element('label', 'rb-live-templates-option');
			const box = element('input', ''); box.type = 'checkbox'; box.checked = entry ? entry[key] : key !== 'staticImport'; box.disabled = !entry || !can(); box.setAttribute('aria-label', label);
			box.addEventListener('change', () => { if (!entry || !can()) return; entry[key] = box.checked; save(); refreshRow(entry); });
			const name = element('span', ''); name.textContent = label;
			row.append(box, name); options.append(row);
		}
		state.boxes = boxes.length; lowerHeight(boxes.length);
	};
	const showApplies = (entry: LiveTemplateEntry | undefined) => {
		const sentence = entry && state.model ? liveTemplatePlaces(state.model.about.contexts[ctx.mode], entry.contexts) : '';
		appliesText.textContent = !entry ? '' : sentence || 'No applicable contexts.'; warning.hidden = !entry || Boolean(sentence); changeText.textContent = entry && !sentence ? 'Define' : 'Change';
		change.setAttribute('aria-disabled', String(!entry || !can())); change.tabIndex = entry && can() ? 0 : -1;
	};
	const showDetails = () => {
		const item = chosen(), entry = item?.entry;
		if (!item || 'path' in item.node) {
			lower.replaceChildren(empty);
			lowerHeight(state.boxes ?? (ctx.mode === 'java' ? 2 : 1));
			return;
		}
		lower.replaceChildren(editor);
		const isFixed = !entry || !can(), value = entry?.text ?? '';
		abbreviation.input.value = liveTemplateName(item.node); description.input.value = entry?.description ?? '';
		abbreviation.input.disabled = description.input.disabled = isFixed; area.readOnly = isFixed; area.disabled = !entry;
		if (area.value !== value) area.value = value;
		showText(entry); showApplies(entry); variables.disabled = isFixed || !liveTemplateNames(value).length;
		showOptions(entry, item.group);
	};

	// Rows in the order shown, so that Up and Down move through the open groups.
	type Visible = { id: string; row: HTMLElement; group: string; box: HTMLInputElement; name: HTMLElement; note?: HTMLElement; node: LiveTemplateNode; entry?: LiveTemplateEntry; parent?: string };
	let visible: Visible[] = [];
	const chosen = () => visible.find(item => item.id === state.selected);
	const current = () => chosen()?.entry;
	const select = (id: string | undefined) => {
		state.selected = id;
		for (const item of visible) item.row.setAttribute('aria-selected', String(item.id === id));
		const item = chosen();
		addTool.disabled = !can(); copyTool.disabled = !can() || !item?.entry; restoreTool.disabled = !can() || !state.model!.removed.length;
		removeTool.disabled = !can() || !item || !isOwnLiveTemplateNode(item.node);
		showDetails();
	};
	const reveal = (row: HTMLElement) => {
		const view = tree.getBoundingClientRect?.(), box = row.getBoundingClientRect?.();
		if (!view || !box) return;
		if (box.top < view.top) tree.scrollTop -= view.top - box.top;
		else if (box.bottom > view.top + tree.clientHeight) tree.scrollTop += box.bottom - view.top - tree.clientHeight;
	};
	const revealSelected = () => { const item = chosen(); if (item) reveal(item.row); };
	const openTo = (path: string) => { path.split('//').forEach((_, at, parts) => state.open.add(parts.slice(0, at + 1).join('//'))); };
	/** Draws the tree after a change, with one row in front. */
	const show = (id: string, group: string, isFocused = true) => { openTo(group); state.selected = id; save(); renderTree(); revealSelected(); if (isFocused) tree.focus?.(); };
	const noted = (entry: LiveTemplateEntry) => entry.description ? ` (${entry.description})` : '';
	const paint = (row: HTMLElement, entry: LiveTemplateEntry) => row.classList.toggle('rb-live-templates-own', state.model!.isChanged(entry));
	/** The name, the note and the colour of a row while its template is written. */
	const refreshRow = (entry: LiveTemplateEntry) => {
		const item = visible.find(other => other.entry === entry); if (!item) return;
		item.name.textContent = entry.abbreviation; item.note!.textContent = noted(entry); item.row.setAttribute('aria-label', entry.abbreviation); paint(item.row, entry);
	};
	const toggle = (entries: readonly LiveTemplateEntry[], isOn: boolean) => { if (!can() || !entries.length) return; for (const entry of entries) entry.isOn = isOn; save(); renderTree(); };
	const line = (node: LiveTemplateNode, id: string, level: number, parent: string | undefined, group: string, entry?: LiveTemplateEntry) => {
		const label = liveTemplateName(node), isFolder = 'path' in node, row = element('div', `rb-live-templates-row rb-live-templates-${isFolder ? 'group' : 'template'} rb-live-templates-level-${level}`);
		row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(level)); row.setAttribute('aria-label', label);
		const box = element('input', 'rb-live-templates-box'), name = element('span', isFolder ? 'rb-live-templates-group-name' : 'rb-live-templates-key'); name.textContent = label;
		box.type = 'checkbox'; box.tabIndex = -1; box.setAttribute('aria-label', label); tree.append(row);
		const item: Visible = { id, row, group, box, name, node, entry, parent }; visible.push(item);
		row.addEventListener('mousedown', () => select(id));
		row.addEventListener('contextmenu', event => { event.preventDefault(); select(id); tree.focus?.(); openMenu({ x: event.clientX, y: event.clientY }); });
		return item;
	};
	const addFolder = (node: LiveTemplateFolder, level: number, parent: string | undefined) => {
		const { path: id } = node, open = state.open.has(id), entries = liveTemplatesIn(node), group = id.split('//')[0];
		const count = (item: LiveTemplateNode): number => 'path' in item ? item.children.reduce((sum, child) => sum + count(child), 0) : 1, off = entries.filter(entry => !entry.isOn).length;
		const { row, box, name } = line(node, id, level, parent, group); row.setAttribute('aria-expanded', String(open));
		const twisty = element('span', `rb-live-templates-twisty codicon codicon-chevron-${open ? 'down' : 'right'}`);
		twisty.setAttribute('aria-hidden', 'true');
		const fold = () => { if (open) state.open.delete(id); else state.open.add(id); renderTree(); };
		twisty.addEventListener('click', fold); name.addEventListener('dblclick', fold);
		box.checked = !off; box.indeterminate = off > 0 && off < count(node); box.disabled = !can() || !entries.length;
		box.addEventListener('change', () => toggle(entries, off > 0));
		row.append(twisty, box, name);
		if (open) node.children.forEach((child, index) => {
			if ('path' in child) { addFolder(child, level + 1, id); return; }
			const entry = 'entry' in child ? child.entry : undefined, item = line(child, entry?.id ?? `${id}\u0000${index}`, level + 1, id, group, entry), note = element('span', 'rb-live-templates-note');
			item.box.checked = entry?.isOn ?? true; item.box.disabled = !entry || !can(); item.box.addEventListener('change', () => { if (entry) toggle([entry], item.box.checked); });
			item.note = note; note.textContent = entry ? noted(entry) : ''; item.row.append(item.box, item.name, note); if (entry) paint(item.row, entry);
		});
	};
	const renderTree = () => {
		const scroll = tree.scrollTop; tree.replaceChildren(); visible = []; defaultKey.value = state.model?.expandWith ?? 'tab'; defaultKey.disabled = !can();
		for (const node of liveTemplateFolders(ctx.mode, state.model)) addFolder(node, 1, undefined);
		select(chosen() ? state.selected : undefined); tree.scrollTop = scroll;
	};

	// ----- What the buttons and the menu do
	const add = (item: Partial<LiveTemplateItem> = {}, wanted?: string) => {
		const at = chosen(), group = wanted ?? at?.entry?.group ?? (at && 'path' in at.node ? at.node.path : at?.parent) ?? 'user', entry = state.model!.add({ ...item, group });
		show(entry.id, group, false); abbreviation.input.focus?.(); abbreviation.input.select?.();
	};
	const copied = (entry: LiveTemplateEntry): LiveTemplateItem => { const { id, of, isOn, ...item } = entry; void id; void of; void isOn; return { ...item, variables: liveTemplateVariables(entry) }; };
	const duplicate = () => { const entry = current(); if (entry && can()) add(copied(entry), entry.group); };
	const remove = () => {
		const item = chosen(); if (!item || removeTool.disabled) return; const { model } = state, gone = new Set(liveTemplatesIn(item.node)), at = visible.indexOf(item);
		model!.rows = model!.rows.filter(entry => !gone.has(entry)); if ('path' in item.node) { const { path } = item.node; model!.groups = model!.groups.filter(group => group !== path && !group.startsWith(`${path}//`)); }
		// The next row of the same group comes in front, or the one before.
		const next = visible.slice(at + 1).find(other => other.parent === item.parent && !(other.entry && gone.has(other.entry))) ?? visible[at - 1]; state.selected = next?.id; save(); renderTree(); revealSelected(); tree.focus?.();
	};
	const paths = () => { const found: string[] = [], walk = (nodes: readonly LiveTemplateNode[]) => { for (const node of nodes) if ('path' in node) { found.push(node.path); walk(node.children); } }; walk(liveTemplateFolders(ctx.mode, state.model)); return found; };
	const createGroup = async () => { const name = await askLiveTemplateGroup(ctx.dialogs, 'Create New Group', paths()); if (!name || isGone) return undefined; state.model!.groups.push(name); return name; };
	const openAdd = () => {
		if (!can()) return; const box = addTool.getBoundingClientRect();
		const choices = chooseNumbered(ctx.dialogs.root, { x: box.left, y: box.bottom + 2, top: box.top - 2 }, '', [{ label: 'Live Template' }, { label: 'Template Group…' }], () => addTool.focus());
		void choices.answer.then(async index => { if (index === undefined || isGone) return; if (!index) { add(); return; } const name = await createGroup(); if (name) show(name, name); });
	};
	const move = (entry: LiveTemplateEntry, group: string) => { entry.group = group; show(entry.id, group); };
	const rename = async () => {
		const node = chosen()?.node; if (!node || !('path' in node) || !can() || !isOwnLiveTemplateNode(node)) return;
		const { path } = node, name = await askLiveTemplateGroup(ctx.dialogs, 'Rename', paths(), path); if (!name || name === path || isGone) return;
		const renamed = (group: string) => group === path ? name : group.startsWith(`${path}//`) ? `${name}${group.slice(path.length)}` : group;
		for (const entry of state.model!.rows) entry.group = renamed(entry.group); state.model!.groups = state.model!.groups.map(renamed); state.open = new Set([...state.open].map(renamed)); show(name, name);
	};
	const paste = () => { if (state.copied && can()) add(state.copied); };
	const openMenu = (point: { x: number; y: number }) => {
		const item = chosen(); if (!item) return; const entry = can() ? item.entry : undefined, { node } = item;
		const copies: RecordedMenuEntry[] = [{ title: 'Cut', key: 'Ctrl+X' }, { title: 'Copy', key: 'Ctrl+C', run: entry && (() => { state.copied = copied(entry); }) }, { title: 'Paste', key: 'Ctrl+V', run: can() && state.copied ? paste : undefined }];
		ctx.dialogs.menu(point, 'Live template', 'path' in node ? [{ title: 'Rename', key: 'Shift+F6', run: can() && isOwnLiveTemplateNode(node) ? () => void rename() : undefined }, { title: 'Change context…' }, ...copies] : [
			entry ? { title: 'Move', rows: [...paths().filter(path => path !== entry.group).map((path): RecordedMenuEntry => ({ title: path, run: () => move(entry, path) })), '-', { title: 'New group…', run: () => void createGroup().then(name => { if (name) move(entry, name); }) }] } : { title: 'Move' },
			{ title: 'Change context…', run: entry && (() => openPlaces(point)) }, ...(entry && state.model!.isRestorable(entry) ? [{ title: 'Restore defaults', run: () => { state.model!.restore(entry); show(entry.id, entry.group); } }] : []), ...copies]);
	};
	const openPlaces = (at: { x: number; y: number }) => {
		const entry = current(); if (!entry || !can()) return; closeChild?.();
		const close = showLiveTemplatePlaces(ctx.dialogs, { mode: ctx.mode, at, places: state.model!.about.contexts[ctx.mode], read: () => entry.contexts,
			write: next => { entry.contexts = next; save(); refreshRow(entry); showText(entry); showApplies(entry); showOptions(entry, ''); }, done: () => { closeChild = undefined; }, back: () => { if (!isGone) change.focus?.(); } });
		closeChild = close;
	};

	tree.addEventListener('keydown', event => {
		const at = visible.findIndex(item => item.id === state.selected), now: Visible | undefined = visible[at], isFolder = now && 'path' in now.node, held = event.ctrlKey && event.key.toLowerCase();
		const other = event.key === 'Insert' && event.altKey ? openAdd : event.key === 'Delete' && !event.ctrlKey && !event.shiftKey ? remove : held === 'd' ? duplicate : held === 'v' ? paste : held === 'c' ? () => { if (now?.entry) state.copied = copied(now.entry); }
			: event.key === 'F6' && event.shiftKey ? () => void rename() : event.key === 'ContextMenu' || event.key === 'F10' && event.shiftKey ? () => { if (now) { const box = now.row.getBoundingClientRect(); openMenu({ x: box.left + 60, y: box.bottom }); } } : undefined;
		if (other) { event.preventDefault(); other(); return; }
		if (event.ctrlKey || event.altKey || event.metaKey) return;
		if (event.key === ' ' && now) {
			event.preventDefault();
			if (!now.box.disabled) { const entries = liveTemplatesIn(now.node); toggle(entries, entries.some(entry => !entry.isOn)); }
			return;
		}
		if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && now) {
			event.preventDefault();
			const open = state.open.has(now.id);
			if (!isFolder || (event.key === 'ArrowLeft' && !open)) {
				if (event.key === 'ArrowLeft' && now.parent) { select(now.parent); revealSelected(); }
				return;
			}
			if (event.key === 'ArrowLeft') state.open.delete(now.id);
			else if (!open) state.open.add(now.id);
			else return;
			renderTree();
			return;
		}
		const next = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? Math.max(at - 1, 0) : event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : -1;
		if (next < 0 || next >= visible.length || next === at) return;
		event.preventDefault(); select(visible[next].id); reveal(visible[next].row);
	});
	tree.addEventListener('scroll', () => { state.scroll = tree.scrollTop; });
	renderTree();
	const ready = state.model ? Promise.resolve() : Promise.resolve().then(() => ctx.load(ctx.value())).then(about => {
		// The page was left or put back while its templates were read.
		if (isGone || state.model || !about) return;
		state.model = new LiveTemplatesModel(about, ctx.value()); const { scroll } = state; renderTree(); tree.scrollTop = scroll;
	});
	return {
		element: root, defaultRow, ready, add,
		// Called once the page is in the dialog: the tree scrolls back to where it was.
		attached: () => { tree.scrollTop = state.scroll; },
		dispose: () => { isGone = true; closeChild?.(); },
	};
}

/** Save as Live Template…: the same page in a window of its own with the new template in front. */
export async function showSaveAsLiveTemplate(host: any, options: Omit<LiveTemplatesContext, 'state' | 'stage'> & { seed: { text: string; contexts: string[] }; write(value: unknown): Promise<void> }): Promise<void> {
	const { dialogs, seed } = options, about = await options.load(options.value()); if (!about) return;
	const document = dialogs.root.ownerDocument, view = document.defaultView!, model = new LiveTemplatesModel(about, options.value()), state: LiveTemplatesState = { open: new Set(), scroll: 0, model };
	const apply = gitPart(document, 'button', 'rb-dialog-button', 'Apply'); let page!: ReturnType<typeof createLiveTemplates>, written = JSON.stringify(options.value()), isWriting = false; apply.type = 'button';
	const answer = gitDialog<true>(dialogs, { title: 'Save as Live Template…', width: Math.min(1539, view.innerWidth - 40), height: Math.min(919, view.innerHeight - 40), help: true }, (content, frame) => {
		const put = async (then?: () => void) => {
			const problem = model.problem(); frame.say(problem); if (problem || isWriting) return; isWriting = true;
			try { const value = model.value(), text = JSON.stringify(value); if (text !== written) { await options.write(value); written = text; } apply.disabled = true; then?.(); }
			catch (error) { frame.say(error instanceof Error ? error.message : String(error)); } finally { isWriting = false; }
		};
		content.classList.add('rb-live-templates-window'); frame.footer.append(apply); apply.addEventListener('click', () => void put());
		page = createLiveTemplates(host, { ...options, state, stage: () => { apply.disabled = false; frame.say(); } }); content.append(page.defaultRow, page.element);
		return { read: () => { void put(() => frame.finish(true)); return undefined; } };
	});
	page.add({ text: seed.text, contexts: seed.contexts, reformat: true }, 'user');
	await answer; page.dispose();
}
// END ROCKETBRAIN LIVE TEMPLATES PAGE
