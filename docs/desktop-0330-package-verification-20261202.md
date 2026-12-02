# Desktop 0.33.0 격리 패키지 점검 (2026-12-02)

확장 `0.187.0` VSIX는 선언된 41개 파일과 ZIP CRC를 대조했다. SHA-256은 `46c20a1c1fcbac0de5419d6303099cba71c3907b6cedb6f954dd231c6e43f6be`다. 이 시점의 집중 소스 검사 181건은 모두 통과했다. 뒤이어 진행한 소스 변경은 이 패키지에 들어 있지 않다.

고정 Code OSS 아카이브에서 Windows Desktop `0.33.0` 설치 파일을 만들었다. SHA-256은 `56236eb0d6d559bf81c4f7868384686ec70496c1fc7331b1cf7b407aea6f221f`다. 별도 디렉터리에 격리 설치했고 설치 종료 코드 0과 내장 확장 `0.187.0`, Desktop 제품 메타데이터 `0.33.0`, VSIX 영수증 해시를 확인했다. 개발용 미서명 패키지이며 GitHub Releases에는 게시하지 않았다.

Craft Anything CLI `0.6.1`의 클린룸 `runtime-ui-read`로 격리 설치본의 접근성 트리 416개 노드를 읽었다. Home의 열기·새 프로젝트·복제·가져오기 버튼과 Java·Database 모드 버튼이 접근성 트리에 있었다. 접근성 읽기는 버튼 클릭이나 화면 배치의 완전한 증거가 아니다. Windows 잠금 상태에서 해당 버튼, Ctrl+클릭, Ctrl+Enter, 그리드 편집을 직접 입력하지 못했으며 원본 IntelliJ IDEA·DataGrip과 같은 조건으로 비교한 관문은 0개다.
