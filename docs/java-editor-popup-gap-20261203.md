# Java 편집기 입력과 팝업 소스 재점검 (2026-12-03)

범위는 IntelliJ IDEA 2026.3의 Java 편집기 Ctrl+클릭, Ctrl+Space, Alt+Enter, Ctrl+Q/Quick Definition이다. 원본 구현 파일이나 자산은 읽지 않았다. [원본의 단일 메서드 Ctrl+클릭 관찰](idea-ctrl-click-observation-20261202.md)과 JetBrains의 [코드 완성](https://www.jetbrains.com/help/idea/auto-completing-code.html), [의도 동작](https://www.jetbrains.com/help/idea/intention-actions.html), [코드 참조 정보](https://www.jetbrains.com/help/idea/viewing-reference-information.html)를 요구사항 근거로 쓴다. 이 문서의 Rocketbrain 판정은 소스 경로 대조이며 현재 설치본 입력 결과가 아니다.

| 입력 | 원본에서 요구하는 흐름 | Rocketbrain 현재 소스 경로 | 남은 차이 |
| --- | --- | --- | --- |
| Ctrl+호버·클릭 | 관찰한 Maven 예제에서 Ctrl을 누른 메서드 이름은 링크와 작은 선언 미리보기를 보였고, 클릭은 선언 파일의 별도 탭으로 이동했다. Ctrl+Alt+Left는 원래 호출 위치로 돌아왔다. 다른 후보·외부 라이브러리는 미관찰이다. | [Java 시작 공급자](../src/java/startup.js)가 file/java 정의 요청에서 JDT LS를 시작·전달한다. [JDT 미들웨어](../src/java/index.js)는 인덱스 준비 뒤 정의 응답을 넘기고, [호버 압축](../src/java/definition-hover.js)은 서명과 원본 선언을 간략화한다. 클릭 제스처와 링크·호버 팝업은 Code OSS 편집기에 맡긴다. | 현재 설치본에서 호버 링크, 선언 미리보기 위치·내용, 클릭 후 탭·캐럿·뒤로 이동을 같은 파일로 검증하지 않았다. 복수 후보, 정의 없음, 인덱싱 중 한 번만 클릭한 경우도 별도 입력 결과가 필요하다. Ctrl+B에는 [직접 정의 명령](../desktop/keyboard-defaults.cjs)과 [선언/사용처 명령](../src/declaration-or-usages.js)이 겹쳐 있으므로 실제 적용 우선순위·단일 결과 표시를 확인해야 한다. |
| Ctrl+Space 반복 | JetBrains 문서는 처음에는 접근 가능한 식별자 목록, 두 번째에는 접근 불가 클래스·멤버, 세 번째에는 프로젝트 전체의 클래스 후보를 같은 완성 흐름에서 제공하고 필요한 import를 넣는다고 설명한다. 팝업에서 선택·문서 보기·설정에 따른 삽입 키가 동작한다. | [키맵](../desktop/keyboard-defaults.cjs)은 첫 호출을 Code OSS 제안 위젯으로, 두 번째를 별도 Java 후보 명령으로, 그 Quick Pick 안의 세 번째를 프로젝트 타입 후보 명령으로 보낸다. [완성 구현](../src/java/second-basic-completion.js)은 기존 위젯을 숨기고 Quick Pick을 열며, 선택 시 현재 접두어를 검증 후 대체한다. | 같은 위치의 한 팝업에서 후보 집합이 확장되지 않고 초점이 Quick Pick으로 옮겨진다. 세 번째는 제한된 타입 문맥과 프로젝트 소스 후보이며 라이브러리·자동 import가 빠져 있다. 선택 시 정규화된 전체 이름을 넣는 경로가 있어 원본의 import 편집 결과와 다르다. 제안 목록의 문서·정렬·삽입 키 설정도 현재 위젯/Quick Pick 간에 일치하지 않는다. |
| Alt+Enter | JetBrains 문서는 커서 문맥의 전구 버튼이나 Alt+Enter가 의도·빠른 수정 목록을 열고, 항목 선택에 따라 미리보기를 자동으로 바꾸며 Enter로 적용한다고 설명한다. Ctrl+Q로 미리보기를 전환할 수 있다. | [확장 키](../package.json)는 Code OSS editor.action.quickFix로 들어가고 [JDT 코드 동작](../src/java/index.js)이 일부 리팩터링 명령을 검토형으로 바꾼다. [작업창 패치](../desktop/workbench/rocketbrainTitlebar.ts)는 목록이 열린 경우 Ctrl+Q에서 edit가 있는 항목만 Code OSS 미리보기 명령으로 보낸다. | 원본의 자동 미리보기·설명 대체·전구 상태/위치·설정과 같은 목록 흐름이 없다. 명령만 있는 항목은 미리보기 대상이 아니며, 미리보기 불가 이유를 같은 위치에서 보여 주는 흐름도 없다. 실제 목록의 포커스·Esc·Enter·취소 후 편집 내용은 설치본 비교가 필요하다. |
| Ctrl+Q와 Quick Definition | JetBrains 문서는 Ctrl+Q가 편집기 옆 Quick Documentation 팝업을 열고 두 번째 Ctrl+Q가 Documentation 도구창으로 보낸다고 설명한다. 팝업 옵션, 링크, 고정 탭과 소스 이동이 있다. Quick Definition은 Ctrl+Shift+I의 별도 코드 미리보기다. | [키맵](../desktop/keyboard-defaults.cjs)의 Ctrl+Q는 문맥에 따라 Code OSS hover, 제안 상세 토글, 코드 동작 미리보기다. [별도 문서 명령](../src/java/code-information-vscode.js)은 JDT hover를 오른쪽 Webview 편집기 탭으로 연다. | 편집기 옆 문서 팝업에서 도구창으로 전환하는 같은 입력 흐름과 핀·히스토리·소스 이동이 없다. Webview는 편집기 탭이므로 도구창 구조와 다르다. Rocketbrain 키맵/매니페스트에는 Ctrl+Shift+I Quick Definition 전용 결선이 보이지 않으며, 기반 Code OSS 키가 남는지는 설치본에서 확인해야 한다. |

## 먼저 검증·구현할 순서

1. 새 0.36.0 격리 설치본에서 합성 Maven 호출 한 곳의 JDT 정의 응답, Ctrl+호버 링크·선언 미리보기, Ctrl+클릭 뒤 선언 탭 이동, Ctrl+Alt+Left 뒤로 이동과 Ctrl+B 재이동을 확인했다. [설치본 검사](desktop-0360-package-verification-20261203.md)는 이 호출 한 곳의 입력 결과다. 사용자 대형 Gradle 프로젝트의 모든 클릭 실패 원인은 아직 확인해야 한다.
2. 완성 팝업을 편집기 위치에 붙이고 반복 Ctrl+Space 때 후보와 선택/문서 초점을 유지한다. 프로젝트·라이브러리 후보, import 편집과 입력 키 설정을 같은 문맥에서 검증한다.
3. Alt+Enter 목록에서 선택 변경 시 자동 미리보기, 미리보기 불가 설명, Ctrl+Q 토글과 취소/적용 결과를 검증한다. Ctrl+Q 문서 팝업·도구창 전환과 Quick Definition을 별도 UI로 연결한다.

완료 기준은 단일 키 등록이나 제공자 응답이 아니라 원본과 현재 설치본의 같은 프로젝트·커서·포커스에서 팝업 위치, 선택, 결과, 뒤로 및 취소 상태가 일치하는 것이다. 현재 이 문서로 새로 성립한 동일 조건 설치본 관문은 0개다.
