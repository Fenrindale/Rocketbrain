# Desktop 0.32.0 패키지 검증 (2026-12-02)

확장 `0.186.0`의 전체 오프라인 회귀는 **2,900건 중 2,594건 통과, 306건 조건부 건너뜀, 실패 0건**이다. VSIX는 선언된 41개 파일의 실제 내용과 ZIP CRC가 일치했다. VSIX SHA-256은 `cd8ba622a0f0361f3f760012e2255aad7a18f4333b2438e8f7ed21a8c1118fce`다.

고정된 Code OSS 배포본과 해당 VSIX로 Desktop `0.32.0` Windows 설치 파일을 만들었다. 설치 파일 SHA-256은 `93d1c7925672ebfee59d06736e9115a60302779eb9d1322d9cd308d204fbba80`이며 개발 채널의 서명되지 않은 빌드다. D 드라이브의 별도 경로에 격리 설치한 결과 종료 코드 0, 격리 표시 파일, 실행 파일, 내장 확장 버전 `0.186.0`, 패치된 workbench 해시, 설치 파일 해시가 패키지 영수증과 일치했다. 설치된 CLI의 `--version` 호출도 종료 코드 0을 반환했다.

Windows 잠금 화면 때문에 이 설치본의 Clone, Run/Debug Configurations, Ctrl+클릭, Database Output 버튼·키를 직접 누르지 않았다. 원본 IntelliJ IDEA·DataGrip과 같은 조건의 설치본 동등성 관문은 이번 패키징으로 채워지지 않는다. `0.32.0`은 아직 GitHub Releases에 게시하지 않았다.
