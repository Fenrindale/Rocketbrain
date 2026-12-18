# Desktop 0.340.0 JSON Schema widget

JSON 파일을 열면 상태 표시줄의 들여쓰기 칸 오른쪽에 원본처럼 그 파일을 검사하는 스키마의 이름이 나온다. 누르면 위로 목록이 열려 파일을 다른 스키마에 묶거나, 스키마 없이 두거나, 묶음 설정을 연다. View ▸ Appearance ▸ Status Bar Widgets의 JSON Schema 행도 이제 켜져 있어서 이 칸을 숨기고 다시 보인다. 이전에는 이 행이 꺼져 있었고 칸도 없었다.

## 원본 기록

IntelliJ IDEA 2026.3 격리본의 관찰용 프로젝트에서 JSON 파일 두 개를 열고 상태 표시줄을 보았다. 프로젝트 설정은 먼저 따로 떠 두었고, 마지막에 원래대로 돌아간 것을 확인했다.

- 아무 스키마에도 묶이지 않은 파일: 칸에 "No JSON schema", 마우스를 올리면 "No JSON Schema defined".
- IDE가 가진 스키마가 이름으로 맞는 파일(HTTP 클라이언트 환경 파일): 칸에 "JSON: " 뒤에 스키마 이름, 설명은 "JSON Schema: " 뒤에 이름과 "(bundled)".
- 칸을 누르면 칸 위에 목록이 열린다. 맨 위에 "Ignore JSON schema for file"과 "New Schema Mapping…", 줄을 긋고 "Registered schemas" 제목 아래에 스키마 이름이 가나다순으로 나온다. IDE가 가진 것 뒤에 SchemaStore 목록이 이어진다.
- 목록에서 "JSON Schema 7"을 고르면 프로젝트에 그 이름의 묶음이 생기고 파일 경로가 들어간다. 칸은 "JSON Schema 7"(앞에 JSON: 없음), 설명은 "JSON Schema: JSON Schema 7"이 된다. 다시 열면 두 번째 줄이 "Edit Schema Mappings…"로 바뀐다.
- "Ignore JSON schema for file"을 고르면 그 파일이 앞의 묶음에서 빠지고(파일이 하나뿐이던 묶음은 사라진다) 스키마 없음 표시가 따로 남는다. 칸은 "No JSON schema"이고, 목록의 첫 줄이 "Stop Ignoring JSON Schema for file"이 된다. 그것을 고르면 표시가 사라져 처음 상태로 돌아간다.
- "New Schema Mapping…"은 Settings의 Languages & Frameworks ▸ Schemas and DTDs ▸ JSON Schema Mappings를 열고 "New Schema"라는 새 묶음에 이 파일을 넣어 둔다. Cancel로 닫았다.
- 칸 오른쪽의 아이콘은 MCP Server 칸이다. 누르면 MCP 서버를 켜는 상자와 설명이 나온다. 켜지 않았다.
- Java 파일에서는 JSON Schema 칸이 보이지 않았다. Language Services와 File System Sync 칸은 Java 파일과 JSON 파일 어디에서도 보이지 않았다.

## 바뀐 것

| 자리 | 동작 |
| --- | --- |
| 칸 | JSON과 JSONC 파일이 앞에 있을 때만 들여쓰기 칸과 Read-Only 자물쇠 사이에 나온다 |
| 글 | 묶음이 없으면 "No JSON schema", 프로젝트나 사용자가 묶은 스키마는 그 이름, Rocketbrain이 가진 스키마가 파일 이름으로 맞으면 "JSON: 이름" |
| 설명 | "No JSON Schema defined", "JSON Schema: 이름", 가진 스키마는 끝에 "(bundled)" |
| 목록 | 원본과 같은 순서로 Ignore JSON schema for file 또는 Stop Ignoring JSON Schema for file, New Schema Mapping… 또는 Edit Schema Mappings…, 줄, Registered schemas, 스키마 이름 |
| 스키마 고르기 | 프로젝트의 `json.schemas`에 그 스키마와 이 파일(`${workspaceFolder}/경로`)을 넣는다. 같은 스키마의 묶음이 있으면 거기에 파일을 더한다. 이 파일만 가리키던 다른 묶음에서는 파일이 빠진다 |
| Ignore | 이 파일만 가리키던 묶음에서 파일을 빼고 빈 스키마 `{}`로 "스키마 없음"을 남긴다. 칸은 "No JSON schema"이다 |
| Stop Ignoring | 그 표시를 지운다 |
| New/Edit Schema Mappings… | Settings의 JSON Schema Mappings 쪽을 연다. DataGrip 모드에서는 Languages ▸ Schemas and DTDs ▸ JSON Schema Mappings |
| 메뉴 | View ▸ Appearance ▸ Status Bar Widgets ▸ JSON Schema가 켜져 있고 칸을 숨기거나 보인다. Java와 DataGrip 모드 모두 |
| JSON Schema Mappings | Settings의 이 쪽이 프로젝트의 묶음을 먼저, 사용자의 묶음을 그 뒤에 스키마 이름으로 보인다(JSON Schema 7, TSConfig, 스키마 없음 표시는 No JSON schema). 이전에는 사용자 설정만 읽어서 프로젝트 묶음이 보이지 않았고, 이름 대신 파일 패턴을 썼다 |

## 스스로 정한 것

- 묶음은 Code OSS의 JSON 검사가 읽는 `json.schemas`에 둔다. 원본은 `.idea/jsonSchemas.xml`에 이름을 붙여 둔다. `json.schemas`에는 이름이 없으므로 칸의 이름은 스키마 주소로 찾는다.
- Registered schemas는 Rocketbrain에 들어 있는 확장이 Code OSS에 알려 준 스키마다. 원본이 같은 스키마를 부르는 이름(JSON Schema 7, TSConfig, JSConfig, Babelrc, Typings)은 그대로 쓰고, 나머지는 그 스키마가 맡는 첫 파일 이름으로 부른다. Code OSS 자체 설정 파일의 스키마는 넣지 않는다.
- 같은 이름에 주소가 둘이면(TSConfig처럼 웹 주소와 앱 안 파일) 웹 주소를 쓴다. 앱 안 파일 경로는 업데이트 때 바뀔 수 있기 때문이다.
- 와일드카드가 든 묶음은 다른 파일에도 걸리므로 스키마를 바꾸거나 Ignore할 때 건드리지 않는다.

## 원본과 다른 점

- SchemaStore 목록은 나오지 않는다. 원본은 수백 개를 더 보여 준다.
- Rocketbrain이 가진 스키마가 이름으로 맞는 파일(tsconfig.json, package.json 같은 것)은 Ignore할 수 없어 그 줄이 꺼져 있다. Code OSS의 JSON 검사가 그런 스키마를 늘 함께 쓰기 때문이다.
- New Schema Mapping…은 Settings 쪽만 연다. 원본처럼 "New Schema" 묶음을 미리 만들어 두지 않는다. Rocketbrain의 JSON Schema Mappings 쪽은 묶음 목록만 보여 준다.
- 목록은 Rocketbrain의 다른 상태 표시줄 목록처럼 메뉴 모양이고 아이콘과 검색 칸이 없다.
- YAML 파일의 칸은 원본에서 보지 않았으므로 만들지 않았다.
- MCP Server, Language Services, File System Sync 칸은 아직 없고 그 메뉴 행도 꺼져 있다.
- 상태 표시줄 왼쪽 끝의 `{ }` 아이콘은 Code OSS의 언어 상태 칸이다. 원본의 JSON 파일에는 없다. 이 판에서 바꾸지 않았다.

## 시험

- `test/json-schema-widget-vscode.test.js`: fileMatch 읽기, 칸의 글과 설명, 스키마 고르기, Ignore와 Stop Ignoring, 묶음 쪽 열기, 꺼진 Ignore, 사용자 묶음.
- `test/desktop-status-widgets.test.js`: 칸 위에 목록을 열고 고른 줄을 확장에 돌려준다. 잘못된 요청은 열지 않는다.
- `test/desktop-workbench.test.js`: Status Bar Widgets의 JSON Schema 행이 칸을 숨긴다.
- `test/desktop-recorded-pages.test.js`: JSON Schema Mappings 쪽이 프로젝트와 사용자의 묶음을 스키마 이름으로 보인다.

시험판에서는 data.json에 JSON Schema 7을 고르자 칸이 "JSON Schema 7"이 되고 `.vscode/settings.json`에 묶음이 생겼다. 같은 스키마를 고른 check.json은 같은 묶음에 더해졌고, 그 파일의 `"type": 5`에 JSON Schema 7의 오류가 떴다. Ignore를 고르니 오류가 사라지고 목록 첫 줄이 Stop Ignoring JSON Schema for file이 되었으며, 그것을 고르니 묶음이 사라졌다. Edit Schema Mappings…는 Settings의 JSON Schema Mappings 쪽을 열었다. tsconfig.json은 "JSON: TSConfig"이고 Ignore 줄이 꺼져 있었다. Database 모드에서도 칸과 메뉴 행이 같았다.

## 설치본 결과

설치한 0.340.0(커밋 266aac74)에서 시험용 프로젝트의 markup 폴더 파일로 확인했다.

- data.json을 여니 상태 표시줄의 "2 spaces"와 자물쇠 사이에 "No JSON schema"가 나왔다.
- 칸을 누르니 칸 위에 Ignore JSON schema for file, New Schema Mapping…, 줄, Registered schemas 제목, 스키마 이름들이 열렸다. devcontainer.json은 한 번만 나왔다.
- JSON Schema 7을 고르니 프로젝트의 `.vscode/settings.json`에 draft-07 주소와 `${workspaceFolder}/markup/data.json`이 들어갔고 칸이 "JSON Schema 7"이 되었다. 다시 여니 두 번째 줄이 Edit Schema Mappings…였다.
- Edit Schema Mappings…를 누르니 Settings의 Languages & Frameworks ▸ Schemas and DTDs ▸ JSON Schema Mappings가 열리고 목록에 "JSON Schema 7"이 있었다. Escape로 닫았다.
- Ignore JSON schema for file을 고르니 묶음이 빈 스키마 `{}`로 바뀌고 칸이 "No JSON schema"가 되었다. 다시 여니 첫 줄이 Stop Ignoring JSON Schema for file이었다. 그것을 고르니 `json.schemas`가 지워져 설정 파일이 처음과 같아졌다.
- tsconfig.json에서는 칸이 "JSON: TSConfig"였고 목록의 Ignore 줄이 흐리게 꺼져 있었다.
- Database 모드로 바꾸어도 칸이 그대로 "JSON: TSConfig"였다.
- 주 메뉴의 켜진 행은 Java 417개(꺼짐 109), Database 249개(꺼짐 70)다. Test History 아래의 실행 다섯 줄을 한 행으로 세면 841행 가운데 662행, 78.7%다.

누르지 않은 것: SchemaStore에서 내려받아야 하는 스키마, New Schema Mapping…(Edit Schema Mappings…와 같은 쪽을 연다).
