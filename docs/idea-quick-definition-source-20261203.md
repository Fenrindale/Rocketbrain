# Java Quick Definition 소스 연결 (2026-12-03)

[IntelliJ IDEA 공식 설명](https://blog.jetbrains.com/idea/2023/04/quick-features-in-intellij-idea/)은 Windows `Ctrl+Shift+I`와 View > Quick Definition이 선언 소스를 현재 편집기 안의 팝업으로 보여 주며, Javadoc을 보여 주는 Quick Documentation과 구분된다고 설명한다. 원본 2026.3 설치본에서 이 팝업을 실제로 입력한 기록은 아직 없다.

Rocketbrain은 Java 모드의 신뢰된 로컬 프로젝트 편집기에 `Ctrl+Shift+I`를 연결했다. 명령은 현재 커서의 정의 공급자 결과를 확인한 뒤 Code OSS의 Peek Definition을 연다. 이 인라인 소스 미리보기는 호출 파일 탭을 유지하고 Code OSS가 Esc와 초점을 처리한다. 정의가 없거나 조회 중 문서·커서·신뢰 상태가 바뀌면 미리보기를 열지 않는다. 명령은 코드 상황 메뉴에도 있다.

이 구현은 **편집기 안의 인라인 Peek**다. 원본의 떠 있는 Quick Definition 팝업과 크기·위치·메뉴·링크 동작이 같다는 근거는 없다. View 메뉴의 원본 위치도 아직 연결하지 않았다. 한 번의 정의 공급자 검사 뒤 Peek 명령이 공급자를 다시 호출할 수 있으므로 인덱스 변화 중 두 결과가 다를 수 있다.

`test/quick-definition-vscode.test.js`와 `test/desktop-keyboard-defaults.test.js`의 집중 시험 15건이 통과했다. Java 모드 키 조건, 정상 정의, 정의 없음, 신뢰 거부, 응답 중 커서 변경, 공급자 오류를 검사했다. 이 테스트는 설치본 팝업 위치를 검증하지 않는다.

0.37.0 격리 설치본(내장 확장 0.191.0)의 일회용 Maven 예제에서 [설치본 입력 하네스](../test/java-quick-definition-installed.cjs)로 `greeter.greet`에 Ctrl+Shift+I를 눌렀다. 정의 공급자 결과 1건과 `Greeter.java` 코드가 보이는 인라인 Peek을 확인했고, `App.java` 탭은 유지됐다. Esc 뒤 Peek이 닫히고 호출 편집기로 초점이 돌아왔으며 원본 파일 SHA-256은 변하지 않았다. 결과와 화면은 제외된 `research/captures/quick-definition-installed-0370/quick-definition-FQCBUl/`에 보관했다. 이는 **합성 Maven 호출 한 곳**의 설치본 입력 결과이며 원본 IntelliJ 2026.3에서 같은 입력의 팝업 크기·위치·초점·결과를 비교한 증거는 아니다.
