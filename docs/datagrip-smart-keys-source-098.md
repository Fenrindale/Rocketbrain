# DataGrip Smart Keys 소스 범위

DataGrip 2026.3의 [Smart Keys 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys.html)은 **Settings → Editor → General → Smart Keys**에 있다. 괄호·따옴표 자동 닫기와 선택 영역 둘러싸기 외에 Home/End, CamelHumps, Tab, Enter, Backspace, 붙여넣기와 재포맷 동작도 다룬다. 이 문서는 공개 동작과 독립 Code OSS 호스트 설정을 기준으로 작성했으며 JetBrains 코드·바이너리·리소스를 읽지 않았다.

Rocketbrain의 Database 모드 설정 트리에 같은 위치의 Smart Keys 페이지를 추가했다. 다음 세 체크박스는 실제 Code OSS 편집기 설정을 **애플리케이션 범위**로 갱신한다. 변경은 Apply/OK 전에는 저장되지 않고 Cancel로 폐기된다. 기존 `always`·`beforeWhitespace` 전략은 화면에서 켜짐으로 읽되, 사용자가 체크박스를 다시 켜면 `languageDefined`로 설정한다.

| 화면 항목 | Code OSS 설정 | 켜짐 / 꺼짐 | SQL에서 확인한 범위 |
| --- | --- | --- | --- |
| Insert pair brackets `()`, `[]`, `{}` | `editor.autoClosingBrackets` | `languageDefined` / `never` | 번들 SQL 언어 설정의 세 괄호 쌍 |
| Insert pair quote | `editor.autoClosingQuotes` | `languageDefined` / `never` | 번들 SQL 언어 설정의 작은·큰따옴표 쌍 |
| Surround selection on typing quote or brace | `editor.autoSurround` | `languageDefined` / `never` | 번들 SQL 언어 설정의 둘러싸기 쌍 |

정확한 0.96.1 격리 설치 패키지의 [호스트 정적 감사](p1-packaged-host-static-audit-098.md)는 이 설정 키가 Workbench에서 읽히는 것을 확인했다. 고정 Code OSS 1.143.1의 `editorOptions.ts`에는 위 설정의 값과 편집기 옵션 연결이 있고, 번들 `extensions/sql/language-configuration.json`에는 SQL 쌍이 선언돼 있다. Rocketbrain 설정 화면은 이 호스트 구성을 사용한다.

범위는 세 설정에 한정된다. DataGrip의 `< >` 자동 쌍은 번들 SQL 언어 설정에 없으며, 괄호 종류별 독립 체크박스도 제공하지 않는다. Home/End, CamelHumps, 이중 Ctrl 다중 커서, Tab으로 닫는 기호 밖으로 이동, Enter/Backspace와 붙여넣기·재포맷 선택지는 이 페이지에 연결되지 않았다. 언어별 차이, 원본·설치본 화면 배치와 실제 키 입력 결과도 아직 비교하지 않았다. 소스 시험은 설정 트리 위치, 기존 값 표시, Apply/Cancel, 다른 설정값 보존, 재열기, Java 모드에서 페이지 제외를 확인한다.
