// BEGIN ROCKETBRAIN LIVE TEMPLATES PAGE
// Editor > Live Templates as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-live-templates-0261.png and .json,
// with Java's sout selected in -sout-0261.*; orig-dg/settings-live-templates-0261.png and .json, with SQL's col selected in
// -col-0261.*; every row in the -allrows-0261.txt files). A bordered list with Add, Remove, Duplicate and Restore over a tree of
// language groups, folded at first, each template with a check box and its abbreviation; under it the selected template's
// abbreviation, description, text, Edit Variables, its options and where it applies. Rocketbrain's built-in Java live templates
// (src/java/live-templates.js) can be turned off one by one; the other rows keep the recorded mark and are disabled. The
// originals' descriptions and template texts are not copied: a row shows its abbreviation, and only Rocketbrain's own templates
// show a description and text, in Rocketbrain's words.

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

// Rocketbrain's built-in Java live templates that the originals list under the same abbreviation, with Rocketbrain's description and
// text (the body of src/java/live-templates.js written with $NAME$ variables and $END$ for where the caret ends).
export const rocketbrainJavaLiveTemplates: ReadonlyMap<string, { description: string; text: readonly string[] }> = new Map([
	['main', { description: 'Java entry point', text: ['public static void main(String[] args) {', '    $END$', '}'] }],
	['sout', { description: 'Print a value', text: ['System.out.println($value$);$END$'] }],
	['serr', { description: 'Print an error', text: ['System.err.println($message$);$END$'] }],
	['fori', { description: 'Index loop', text: ['for (int $i$ = 0; $i$ < $limit$; $i$++) {', '    $END$', '}'] }],
	['iter', { description: 'Enhanced for loop', text: ['for ($Object$ $item$ : $items$) {', '    $END$', '}'] }],
]);
export const liveTemplatesDisabledKey = 'rocketbrain.java.liveTemplatesDisabled';

export interface LiveTemplatesContext {
	mode: 'java' | 'database';
	// The staged list of Rocketbrain templates turned off, and the place to stage a change.
	disabled(): readonly string[];
	stage(next: string[]): void;
	// False while a policy sets the list.
	usable: boolean;
	// Kept while the page is drawn again: the selected row, the open groups, the tree's scroll position and the number of option
	// boxes the part under the tree last made room for.
	state: { selected?: string; open: Set<string>; scroll: number; boxes?: number };
}

// The option boxes of a selected template: a Java template has three in IntelliJ IDEA (-sout-0261), a Groovy template two
// (-groovy-0261) and DataGrip's SQL template one (-col-0261). Other groups follow the one recorded in the same product.
const liveTemplateOptions = (mode: 'java' | 'database', group: string): readonly (readonly [string, boolean])[] =>
	mode === 'database' ? [['Reformat according to style', true]] :
		group === 'Java' ? [['Reformat according to style', true], ['Use static import if possible', false], ['Shorten FQ names', true]] :
			[['Reformat according to style', true], ['Shorten FQ names', true]];

export function createLiveTemplates(host: any, ctx: LiveTemplatesContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const groups = liveTemplateGroups[ctx.mode];
	const live = (path: readonly string[]) =>
		ctx.mode === 'java' && path.length === 2 && path[0] === 'Java' && rocketbrainJavaLiveTemplates.has(path[1]);
	const checked = (path: readonly string[]) => !live(path) || !ctx.disabled().includes(path[path.length - 1]);
	const all = (rows: readonly LiveTemplateRow[], path: readonly string[]): boolean[] => rows.flatMap(row =>
		typeof row === 'string' ? [checked([...path, row])] : all(row[1], [...path, row[0]]));

	const root = element('div', `rb-live-templates rb-live-templates-${ctx.mode}`);
	const list = element('div', 'rb-live-templates-list');
	const tools = element('div', 'rb-settings-list-tools'); tools.setAttribute('role', 'toolbar');
	for (const [label, icon] of [['Add', 'add'], ['Remove', 'remove'], ['Duplicate', 'copy'], ['Restore deleted default templates', 'discard']]) {
		const button = element('button', `rb-file-colors-tool codicon codicon-${icon}`); button.type = 'button';
		button.title = label; button.setAttribute('aria-label', label); button.disabled = true; tools.append(button);
	}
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
	const field = (label: string, className: string) => {
		const name = element('label', 'rb-live-templates-label'); name.textContent = label;
		const input = element('input', `rb-live-templates-input ${className}`); input.type = 'text'; input.disabled = true;
		input.setAttribute('aria-label', label.replace(/:$/, ''));
		return { name, input };
	};
	const abbreviation = field('Abbreviation:', 'rb-live-templates-abbreviation');
	const description = field('Description:', 'rb-live-templates-description');
	const names = element('div', 'rb-live-templates-names');
	names.append(abbreviation.name, abbreviation.input, description.name, description.input);
	const body = element('div', 'rb-live-templates-body');
	const left = element('div', 'rb-live-templates-left');
	const textName = element('span', 'rb-live-templates-label rb-live-templates-text-name'); textName.textContent = 'Template text:';
	const text = element('div', 'rb-live-templates-text'); text.setAttribute('role', 'textbox'); text.setAttribute('aria-readonly', 'true');
	text.setAttribute('aria-label', 'Template text');
	const applies = element('div', 'rb-live-templates-applies');
	const change = element('span', 'rb-settings-link rb-live-templates-change'); change.textContent = 'Change';
	change.setAttribute('role', 'link'); change.setAttribute('aria-disabled', 'true');
	left.append(textName, text, applies, change);
	const right = element('div', 'rb-live-templates-right');
	const variables = element('button', 'rb-live-templates-variables'); variables.type = 'button'; variables.textContent = 'Edit Variables…';
	variables.disabled = true;
	const options = element('div', 'rb-live-templates-options'); options.setAttribute('role', 'group'); options.setAttribute('aria-label', 'Options');
	right.append(variables, options);
	body.append(left, right);
	editor.append(names, body);

	// Rocketbrain's height for the part under the divider: the options' boxes at 25 px each over 189 px of the rest.
	const lowerHeight = (boxes: number) => { lower.style.height = `${189 + 25 * boxes}px`; };
	const showOptions = (group: string) => {
		const title = element('div', 'rb-live-templates-options-title');
		const titleText = element('span', ''); titleText.textContent = 'Options';
		title.append(titleText, element('span', 'rb-live-templates-options-line'));
		const expand = element('div', 'rb-live-templates-expand');
		const expandName = element('label', 'rb-live-templates-label'); expandName.textContent = 'Expand with';
		const expandWith = element('select', 'rb-live-templates-expand-with'); expandWith.disabled = true;
		expandWith.setAttribute('aria-label', 'Expand with');
		const choice = element('option', ''); choice.value = 'default'; choice.textContent = 'Default (Tab)'; expandWith.append(choice);
		expand.append(expandName, expandWith);
		options.replaceChildren(title, expand);
		const boxes = liveTemplateOptions(ctx.mode, group);
		for (const [label, value] of boxes) {
			const row = element('label', 'rb-live-templates-option');
			const box = element('input', ''); box.type = 'checkbox'; box.checked = value; box.disabled = true; box.setAttribute('aria-label', label);
			const name = element('span', ''); name.textContent = label;
			row.append(box, name); options.append(row);
		}
		ctx.state.boxes = boxes.length;
	};
	const showDetails = () => {
		const item = visible.find(entry => entry.id === ctx.state.selected);
		if (!item?.key) {
			lower.replaceChildren(empty);
			lowerHeight(ctx.state.boxes ?? (ctx.mode === 'java' ? 2 : 1));
			return;
		}
		lower.replaceChildren(editor);
		const own = live(item.path) ? rocketbrainJavaLiveTemplates.get(item.key) : undefined;
		abbreviation.input.value = item.key; description.input.value = own?.description ?? '';
		text.replaceChildren(...(own?.text ?? []).map(line => { const row = element('div', 'rb-live-templates-text-line'); row.textContent = line; return row; }));
		applies.textContent = own ? 'Applicable in Java files.' : '';
		showOptions(item.path[0]);
		lowerHeight(ctx.state.boxes ?? 1);
	};

	// Rows in the order shown, so that Up and Down move through the open groups. A row without a key is a group.
	type Visible = { id: string; row: HTMLElement; path: string[]; key?: string; box: HTMLInputElement; parent?: string };
	let visible: Visible[] = [];
	const select = (id: string | undefined) => {
		ctx.state.selected = id;
		for (const item of visible) item.row.setAttribute('aria-selected', String(item.id === id));
		showDetails();
	};
	const reveal = (row: HTMLElement) => {
		const view = tree.getBoundingClientRect?.(), box = row.getBoundingClientRect?.();
		if (!view || !box) return;
		if (box.top < view.top) tree.scrollTop -= view.top - box.top;
		else if (box.bottom > view.top + tree.clientHeight) tree.scrollTop += box.bottom - view.top - tree.clientHeight;
	};
	const toggle = (key: string, box: HTMLInputElement) => {
		if (box.disabled) return;
		const off = new Set(ctx.disabled());
		if (box.checked) off.delete(key); else off.add(key);
		ctx.stage([...off].sort());
		renderTree();
	};
	const addGroup = (name: string, rows: readonly LiveTemplateRow[], path: string[], parent: string | undefined) => {
		const id = path.join('\u0000'), level = path.length, open = ctx.state.open.has(id);
		const states = all(rows, path);
		const head = element('div', `rb-live-templates-row rb-live-templates-group rb-live-templates-level-${level}`);
		head.setAttribute('role', 'treeitem'); head.setAttribute('aria-level', String(level)); head.setAttribute('aria-expanded', String(open));
		head.setAttribute('aria-label', name);
		const twisty = element('span', `rb-live-templates-twisty codicon codicon-chevron-${open ? 'down' : 'right'}`);
		twisty.setAttribute('aria-hidden', 'true');
		twisty.addEventListener('click', () => { if (open) ctx.state.open.delete(id); else ctx.state.open.add(id); renderTree(); });
		const groupBox = element('input', 'rb-live-templates-box'); groupBox.type = 'checkbox'; groupBox.tabIndex = -1;
		groupBox.checked = states.every(Boolean); groupBox.indeterminate = !groupBox.checked && states.some(Boolean);
		groupBox.disabled = true; groupBox.setAttribute('aria-label', name);
		const label = element('span', 'rb-live-templates-group-name'); label.textContent = name;
		head.append(twisty, groupBox, label); tree.append(head);
		visible.push({ id, row: head, path, box: groupBox, parent });
		head.addEventListener('mousedown', () => select(id));
		if (!open) return;
		rows.forEach((row, index) => {
			if (typeof row !== 'string') { addGroup(row[0], row[1], [...path, row[0]], id); return; }
			const rowPath = [...path, row], rowId = `${id}\u0000${index}`;
			const line = element('div', `rb-live-templates-row rb-live-templates-template rb-live-templates-level-${level + 1}`);
			line.setAttribute('role', 'treeitem'); line.setAttribute('aria-level', String(level + 1)); line.setAttribute('aria-label', row);
			const box = element('input', 'rb-live-templates-box'); box.type = 'checkbox'; box.tabIndex = -1;
			box.checked = checked(rowPath); box.disabled = !live(rowPath) || !ctx.usable;
			box.setAttribute('aria-label', row);
			box.addEventListener('change', () => toggle(row, box));
			const keyText = element('span', 'rb-live-templates-key'); keyText.textContent = row;
			line.append(box, keyText);
			const own = live(rowPath) ? rocketbrainJavaLiveTemplates.get(row) : undefined;
			if (own) { const note = element('span', 'rb-live-templates-note'); note.textContent = `(${own.description})`; line.append(note); }
			tree.append(line);
			visible.push({ id: rowId, row: line, path: rowPath, key: row, box, parent: id });
			line.addEventListener('mousedown', () => select(rowId));
		});
	};
	const renderTree = () => {
		tree.replaceChildren(); visible = [];
		for (const [group, rows] of groups) addGroup(group, rows, [group], undefined);
		select(visible.some(item => item.id === ctx.state.selected) ? ctx.state.selected : undefined);
	};
	tree.addEventListener('keydown', event => {
		const at = visible.findIndex(item => item.id === ctx.state.selected);
		const current = visible[at];
		if (event.key === ' ' && current?.key !== undefined) {
			event.preventDefault();
			if (!current.box.disabled) { current.box.checked = !current.box.checked; toggle(current.key, current.box); }
			return;
		}
		if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && current) {
			event.preventDefault();
			const open = ctx.state.open.has(current.id);
			if (current.key !== undefined || (event.key === 'ArrowLeft' && !open)) {
				if (event.key === 'ArrowLeft' && current.parent) select(current.parent);
				return;
			}
			if (event.key === 'ArrowLeft') ctx.state.open.delete(current.id);
			else if (!open) ctx.state.open.add(current.id);
			else return;
			renderTree();
			return;
		}
		const next = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? Math.max(at - 1, 0) : -1;
		if (next < 0 || next >= visible.length || next === at) return;
		event.preventDefault(); select(visible[next].id); reveal(visible[next].row);
	});
	tree.addEventListener('scroll', () => { ctx.state.scroll = tree.scrollTop; });
	renderTree();
	return {
		element: root,
		// Called once the page is in the dialog: the tree scrolls back to where it was.
		attached: () => { tree.scrollTop = ctx.state.scroll; },
	};
}
// END ROCKETBRAIN LIVE TEMPLATES PAGE
