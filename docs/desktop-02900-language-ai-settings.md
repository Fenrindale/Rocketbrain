# Desktop 0.290.0 언어·AI·Copyright 설정 페이지

Settings에 없던 페이지 가운데 Languages & Frameworks(Database 모드는 Languages), AI, Editor › General › Smart Keys 아래, Editor › Copyright 아래, Language Injections › Advanced를 넣었다.

## 원본 기록

- `orig-idea/sweep-0287`, `orig-dg/sweep-0287`: 두 원본의 설정 페이지 전체.
- `orig-idea/pages-0290`: 한 화면에 다 보이지 않는 페이지의 아래쪽(Markdown, Air › Sessions, Language Injections › Advanced, Copyright › Java, OpenAPI Specifications, JSHint).
- JSHint의 옵션 91줄은 목록에서 그대로 읽었다.

원본의 설정은 저장하지 않고 Escape로 닫았다.

## 바꾼 것

- `desktop/workbench/rocketbrainRecordedPages.ts`: 새 페이지를 원본 기록에서 만들었다. 설명 글과 미리 보기 글은 새로 썼다.
- `desktop/workbench/rocketbrainDatabaseMiscPages.ts`: 펼친 제목의 화살표, 두 줄짜리 목록, 이름 옆에 작은 글이 붙는 목록, 여러 줄 입력 칸, … 단추를 그린다.
- Rocketbrain에서 동작하는 항목
  - Markdown: Preview font size(`markdown.preview.fontSize`), Sync scroll in the editor and preview(`markdown.preview.scrollPreviewWithEditor`, `markdown.preview.scrollEditorWithPreview`).
  - Smart Keys › Markdown: Insert links to images or files on drag-and-drop(`markdown.editor.drop.enabled`).
  - Smart Keys › HTML/CSS: 속성의 따옴표(`html.autoCreateQuotes`), 닫는 태그(`html.autoClosingTags`), 여닫는 태그를 함께 고치기(`editor.linkedEditing`).
  - TypeScript: Show project errors, Show suggestions, Set memory limit과 Add 1024 MB(`js/ts.tsserver.experimental.enableProjectDiagnostics`, `js/ts.suggestionActions.enabled`, `js/ts.tsserver.maxMemory`).
  - Schemas and DTDs › Remote JSON Schemas: Allow downloading JSON Schemas from remote sources(`json.schemaDownload.enable`).
  - Schemas and DTDs › JSON Schema Mappings: `json.schemas`에 있는 스키마를 보인다.
  - XSLT File Associations: 연 프로젝트의 폴더 이름을 보인다.
  - 다른 설정 페이지로 가는 줄(Code Quality Tools, Kotlin Scripting, Stylelint, Smart Keys, Copyright › Formatting의 Scopes)은 그 페이지를 연다.
- AI › Air › MCP Servers, MCP Server › Exposed Tools, Skills는 원본이 그 컴퓨터에서 찾은 서버와 도구를 보인다. Rocketbrain에는 없으므로 빈 목록을 보인다.

나머지 항목은 원본의 값을 보이되 흐리다.

0.289.0 설치본에서 찾은 문제도 고쳤다. 흐린 라디오 버튼이 모두 같은 밝은 동그라미로 보였다. 이제 골라진 버튼에 점이 있다.

## 시험

- `test/desktop-recorded-pages.test.js`: 새 페이지의 번호와 폭, 위 항목들의 저장, 실제 브라우저에서 이름이 잘리거나 겹치지 않는지, 골라진 라디오 버튼에만 점이 있는지.
- 만든 페이지를 모두 브라우저로 그려 원본 그림과 나란히 놓고 보았다.

## 설치본 결과

(설치본 확인 뒤에 적는다.)
