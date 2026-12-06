# DataGrip 설정 ZIP의 제한된 데이터베이스 구성 판독

`src/jetbrains-datagrip-zip.js`는 ZIP을 추출하거나 네트워크에 접속하지 않고 구성요소를 읽는다. [DataGrip 데이터 소스 문서](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)는 IDE 설정 ZIP에 **전역** 데이터 소스만 포함되며, URL 전용 연결의 URL에 넣은 비밀 값은 XML에 남을 수 있다고 설명한다. 따라서 판독기는 프로젝트 수준 XML을 전역으로 승격하지 않고 URL에 사용자 정보·암호·옵션이 섞이면 거절한다.

현재 지원하는 XML 형식은 `options/dataSources.xml` 또는 루트 `dataSources.xml`/`globalDataSources.xml`의 `<application><component name="DataSourceManagerImpl">`에 `source="GLOBAL"`로 선언한 항목이다. MySQL/MariaDB의 단일 TCP JDBC URL, 기본 드라이버 참조, 이름·그룹·사용자명만 후보로 반환한다. 비어 있는 사용자명은 후보로 남기되 연결 전 편집이 필요하다. 드라이버 XML은 `options/databaseDrivers.xml` 또는 `drivers/*.xml`/`jdbc-drivers/*.xml`에서 기본 MySQL/MariaDB 클래스 정보만 읽는다. 사용자 JAR, 드라이버 URL, 다른 공급자나 접속 옵션은 실행하지 않고 `unsupported`에 코드와 짧은 이유를 넣는다. 실제 JetBrains 2026.3 내보내기의 XML 세부 형식이 이 제한된 구조와 같은지는 아직 원본 화면·내보내기 입력으로 확인하지 않았다. [JetBrains 지원의 설정 예](https://intellij-support.jetbrains.com/hc/en-us/community/posts/30812491105298-Structered-way-to-generate-projects-data-source-connections-semi-automatically)는 프로젝트 수준 XML 구조를 보여 주지만 전역 ZIP의 정확한 직렬화를 보증하지 않는다.

ZIP 이름·중복·암호화·링크·압축 방식·전개 크기·CRC를 확인한다. XML은 UTF-8, 1 MiB, 5000개 노드, 깊이 16으로 제한하고 DOCTYPE·ENTITY·네임스페이스를 거절한다. 자격 정보 필드와 외부 URL은 구성요소 적용 후보 생성 자체를 거절한다. ZIP 외부 파일이나 외부 URL은 읽지 않는다.

`node --test test/jetbrains-datagrip-zip.test.js`의 6개 시험이 합성 ZIP에서 지원 후보, 미지원 보고, 자격 정보 차단과 ZIP 안전성 거절을 확인한다. 이는 판독기 단위 검증이며 원본 DataGrip 내보내기 및 Rocketbrain 설치본 입력 검증은 아니다.
