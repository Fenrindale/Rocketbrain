# Basic Support Drivers 행에서 사용자 JDBC 흐름으로 이동

2026-12-05. [DataGrip 2026.3 Basic Support 안내](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)는 `Data Sources and Drivers > Drivers`에서 공급자를 선택해 `Create Data Source`를 누르는 경로와, `Drivers > +`에서 사용자 드라이버의 Name·Custom JARs·Class를 입력하고 Apply한 뒤 `Create Data Source`로 이어지는 경로를 따로 설명한다. [Drivers 일반 설정](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html)은 사용자 JAR과 Class 수동 입력을 기록한다.

기존 소스의 Basic 공급자 행은 `no central dialog adapter` 안내만 보여 줬다. 범용 JDBC 드라이버를 등록하는 상단 `+`는 있었지만, 선택된 Basic 행에는 다음 단계가 없어 공식 화면의 사용자 드라이버 경로를 찾기 어려웠다. Basic 행의 설정 영역에 원본과 같은 **Create Data Source** 버튼을 놓았다. 이 공급자에 번들 드라이버 설정이 없으므로 버튼을 누르면 먼저 기존 사용자 드라이버 초안을 열고, 화면 설명에 로컬 JAR·Class → Apply → JDBC URL 입력 순서를 적었다. 저장된 사용자 드라이버의 다음 버튼도 **Create Data Source**다. 원본의 공급자별 미리 설정된 드라이버, 자동 다운로드, Advanced 속성을 제공하는 것으로 표시하지 않는다.

새 버튼은 사용자 드라이버와 사용자 데이터 소스 어댑터가 모두 등록된 경우에만 활성화된다. 생성된 초안은 공급자 이름을 붙이지 않은 일반 JDBC 드라이버다. 로컬 JAR, Class, URL 템플릿을 입력하고 Apply하면 승인된 드라이버로 저장된다. 그 뒤 별도 데이터 소스의 실제 JDBC URL, 사용자 이름, 일회성 비밀번호로 Test하고 Apply할 수 있다. [범용 JDBC 경로](datagrip-custom-jdbc-070-source.md)의 카탈로그·읽기 SELECT 제한과 JAR 승인·버전 고정 정책이 그대로 적용된다. 기존 [51개 공급자 감사](datagrip-provider-source-audit-115.md)의 Basic 22종 전용 경로 없음, 원본·설치본 연결 관문 **0/357** 상태는 바뀌지 않는다.

`test/desktop-workbench.test.js`의 결합 화면 시험은 Basic 행 → 사용자 드라이버 초안 → Cancel → 재열기에서 초안이 남지 않음을 확인했다. 필수 JAR/Class/URL이 빠진 Apply는 저장을 거절하고 오류와 입력 내용을 유지한다. 수정 후 Apply, Create Data Source, 실제 URL·비밀번호 Test/Apply, 재열기를 확인했으며 비밀번호가 화면 상태나 저장 소스에 포함되지 않는 것도 검사했다. 관련 화면 시험 3/3, 기존 드라이버·소스 세션 시험 8/8과 확장 빌드가 통과했다. 이것은 모의 어댑터를 사용한 **소스 UI 시험**이다. 원본·Rocketbrain 설치본 입력, 실제 Basic 공급자 서버 연결, 드라이버 자동 다운로드, 공급자별 인증과 편집 그리드는 시험하지 않았다.
