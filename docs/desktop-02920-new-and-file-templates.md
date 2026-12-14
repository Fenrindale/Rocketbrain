# Desktop 0.292.0 New와 File and Code Templates

Alt+Insert의 New 목록과 새 파일 이름 창을 원본 모양으로 바꾸고, 새 파일의 내용을 정하는 Editor › File and Code Templates 설정 페이지를 넣었다.

## 원본 기록

- `orig-idea/new-0292`, `orig-dg/new-0292`: 소스 폴더, 다른 폴더, 프로젝트 폴더, 편집기에서 연 New 목록과 이름 창, 파일이 만들어진 뒤의 내용과 커서 자리, 이미 있는 이름과 쓸 수 없는 이름의 안내, EditorConfig와 Resource Bundle 창, New Scratch File 목록.
- `orig-idea/pages-0292/templates`, `orig-dg/pages-0292/templates`: 설정 페이지의 탭마다 사진, 구성 요소, 목록. `templates-act`: 추가, 하위 파일, 복사, 삭제, 고친 뒤 되돌리기, Scheme 바꾸기. 설정은 저장하지 않고 Escape로 닫았다.
- File name 칸과 하위 파일로 파일을 만드는 순서는 원본에 저장해야 볼 수 있어 JetBrains 도움말을 따랐다.

## 바꾼 것

New (`src/project-new-elements.js`, `desktop/workbench/rocketbrainNewElement.ts`)

- 목록의 줄과 순서가 놓인 자리(Java 소스, 다른 폴더, 프로젝트 폴더)와 모드에 따라 원본과 같다. File › New와 트리의 New도 같은 줄을 쓴다. Rocketbrain이 만들 수 없는 줄은 흐리다.
- New Java Class와 Kotlin Class/File은 이름 칸 아래에서 종류를 화살표로 고른다. 이미 있는 이름과 쓸 수 없는 이름은 원본처럼 창 안이나 안내 창으로 알린다.
- New Package는 고른 패키지에서 시작하고 잘못된 이름을 입력하는 동안 알린다. New Directory는 없는 Maven·Gradle 소스 폴더를 권한다.
- EditorConfig File과 Resource Bundle에는 원본의 창이 있다.
- New Scratch File은 편집기 가운데에 언어 목록을 열고 scratch.txt, scratch_1.txt 차례로 만든다.

File and Code Templates (`desktop/workbench/rocketbrainFileTemplatesPage.ts`, `src/file-code-templates.js`)

- Files, Includes, Code, Other 탭과 도구 단추 다섯 개, 편집 칸, 상자 두 개, 설명의 자리가 원본과 같다. Database 모드는 여섯 줄이고 Code가 꺼져 있다. 본문과 설명은 새로 썼다.
- 템플릿을 고치거나 더하면 New가 그 내용으로 파일을 만든다. 더한 템플릿은 New 목록 끝에 나온다.
- File name 칸은 파일 이름과 경로를 정한다. `${NAME}`을 쓰지 않으면 이름을 묻지 않는다. 하위 파일은 부모와 함께 만들어진다. 경로는 프로젝트 밖으로 나가지 못한다.
- Reformat according to style은 만든 파일을 그 파일 종류의 서식기로 정리한다.
- Scheme의 Default는 사용자 설정, Project는 작업 영역 설정에 저장한다(`rocketbrain.fileTemplates`, `rocketbrain.fileTemplateScheme`).
- Rocketbrain이 파일을 만들지 않는 템플릿과 Code, Other 탭은 읽기만 된다.

그 밖에

- 들여쓰기가 아직 없는 파일은 언어의 Indent를 쓴다(`desktop/detected-indent.cjs`). 0.291.0에서는 Tab size를 썼다.
- Show Hidden Tabs 목록에서 Escape를 누르면 목록만 닫힌다.
- HTML 태그의 짝을 함께 고치기, TypeScript 프로젝트 전체의 오류 표시를 켜고 Markdown 미리 보기를 13px로 시작한다.

## 원본과 다른 점

- 패키지 줄 메뉴의 Rebuild(Ctrl+Shift+F9)가 없다.
- 템플릿에서 `${NAME.toUpperCase()}`처럼 값에 붙이는 함수는 쓸 수 없다.
- 템플릿 편집 칸은 글자색을 나누지 않는다.

## 시험

- `test/project-new-elements.test.js`, `test/file-code-templates.test.js`: 목록, 이름 검사, 만들어진 파일, 템플릿 문법, 하위 파일, 신뢰하지 않는 작업 영역.
- `test/desktop-new-element.test.js`, `test/desktop-file-templates.test.js`: 실제 브라우저에서 팝업의 크기와 자리, 키보드, 설정 페이지의 단추와 저장.
- `test/detected-indent.test.js`: 빈 파일과 들여쓰기가 있는 파일.

## 설치본 결과

(설치본 확인 뒤에 적는다.)
