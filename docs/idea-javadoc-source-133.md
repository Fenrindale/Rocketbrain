# IntelliJ Javadoc 흐름과 Rocketbrain 진입점 (133)

2026-12-06. 원본 기준은 [IntelliJ IDEA 2026.3 Javadocs](https://www.jetbrains.com/help/idea/2026.3/javadocs.html)와 [Code reference information](https://www.jetbrains.com/help/idea/2026.3/viewing-reference-information.html)이다. 현지 본문 검토 기록은 `docs/idea-official-body-review-addendum-109.json`의 `IDEA-CAND-109-003`이며, Javadocs 본문 SHA-256은 `98041cd790abe0b1e8f41046cd1bf2e6ef6b885dfb1fa2e0490cfe9c164882e1`이다. 아래는 **공식 문서에서 읽은 흐름과 소스 경로**다. 원본 창에 입력해 확인한 결과가 아니다.

| 원본의 사용자 흐름 | 화면·조건·결과 | Rocketbrain 소스 상태 |
| --- | --- | --- |
| 선언 앞 `/**`+Enter 또는 `///`+Enter | Smart Keys의 Insert documentation comment stub 설정에 따라 문서 주석과 메서드 태그를 완성한다. | 이 입력의 직접 수락 경로는 확인하지 않았다. |
| 선언 이름에서 `Alt+Enter` → Add Javadoc | Java 23 이상은 Markdown 문서 주석을 기본으로 쓰며 Code Generation의 Prefer documentation line comments로 바꿀 수 있다. | 이번 변경에서 **로컬 Java 파일의 확인 가능한 클래스·인터페이스·열거형·메서드·생성자**에 Code Action을 연결했다. 프로젝트 compliance가 23 이상이면 `///`, 22 이하면 `/**` 형식이다. 설정의 선호도 변경은 아직 연결하지 않았다. |
| 선언 이름 끝에서 `..` → Add Javadoc | 명령 완성 목록에서 선택한다. | 별도 완성 목록 경로는 확인하지 않았다. |
| 심벌 hover 또는 `Ctrl+Q`; 다시 `Ctrl+Q` | 먼저 Quick Documentation 팝업, 다음 입력에서 Documentation 도구창. | 기존 `src/java/code-information-vscode.js`가 Java 언어 서비스 결과를 hover와 도구창으로 전달한다. 팝업 배치·옵션까지 같은지는 설치본에서 확인하지 않았다. |
| 주석 gutter 토글 또는 `Ctrl+Alt+Q` | 편집기 안에서 문서 주석을 렌더링·원문으로 전환한다. Settings > Editor > General > Appearance의 Render documentation comments로 기본 표시를 정한다. | 렌더링 gutter·설정 흐름은 구현 근거가 없다. 25개 설정 수락 계약의 `IDEA-UI-758:L49`와 연결된다. |
| Tools > Generate Javadoc | 범위, 필수 Output directory, Visibility 및 기타 옵션을 정한 후 Generate. 실패 내용은 Run 도구창에 나타난다. | Tools 메뉴 대화상자와 JDK `javadoc` 실행 경로는 구현 근거가 없다. |
| 잘못된 태그에서 `Alt+Enter`, 또는 Find Action의 Fix Doc Comment | 태그 수정·삭제, 누락 태그 추가를 제안한다. | 이번 Add Javadoc은 **기존 주석을 고치지 않는다**. 별도 검사·수정 경로가 필요하다. |

## 이번 범위의 입력 수락 조건

1. 신뢰한 로컬 Java 프로젝트의 문서화되지 않은 선언 **이름**에 캐럿을 놓고 `Alt+Enter`를 누르면 Add Javadoc이 뜬다. 일반 메서드 호출, 이미 문서화한 선언, 파싱할 수 없는 선언에는 뜨지 않는다.
2. 선택하면 현재 편집기 문서에 한 번의 되돌리기 가능한 편집으로 주석을 넣는다. 메서드는 파라미터별 `@param`, 값 반환 시 `@return`, 선언된 예외별 `@throws`를 포함한다. 생성자는 반환 태그를 만들지 않는다.
3. 액션이 열린 뒤 문서가 바뀌거나 신뢰가 해제되면 삽입하지 않고 다시 열라고 알린다. 취소하면 코드가 바뀌지 않는다.
4. 단일 줄 선언 머리와 여러 줄 파라미터 목록을 해석하는 범위다. 복잡한 Java 문법, Record 구성 요소, 모든 annotation·제네릭 조합, Java Code Style 선호도는 개별 확인 전 수락하지 않는다.

`Alt+Enter` → `editor.action.quickFix`는 기존 `desktop/keyboard-defaults.cjs`와 `package.json`에 연결돼 있다. 이번 변경의 사용 경로는 `src/extension.js` 한 줄 등록, `src/java/javadoc-vscode.js` Code Action, `src/java/javadoc-stub.js` 생성 계획이다. 새 메뉴나 팝업을 별도로 만들지 않았다.

## 확인 범위

`node --test test/java-javadoc-actions.test.js`로 Java 17/23 형식, 태그, 호출·기존 주석 제외, 변경된 문서 거부를 검사한다. Craft Anything CLI 0.6.1은 `--version`만 확인했다. 공식 문서에서 읽은 흐름은 위 표에만 반영했다. **원본 IntelliJ 입력 0, Rocketbrain 설치본 입력 0, 동일 입력 수락 0**이다. 사용자가 잠금 해제를 알릴 때까지 Craft Anything CLI로도 두 제품에 입력하지 않는다.
