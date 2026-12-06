# 0.79 사용자 JDBC 드라이버 버전 선택 소스 범위

`DG-WF-DRIVER-LIBRARIES-001` 및 `P0-SCREEN-030`의 한 전이를 구현했다. [DataGrip 2026.3 JDBC drivers](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html)는 Drivers의 Driver Files에서 버전을 선택하는 흐름을, [Data Sources and Drivers dialog](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)는 Driver Files·Class와 Apply를 기록한다. 이 문서가 화면 배치의 원본 대조 완료를 뜻하지는 않는다.

중앙 Drivers의 저장된 **사용자 JDBC 드라이버**는 이미 승인된 버전의 JAR, Class, 순서가 있는 추가 JAR을 초안으로 선택한다. 선택 직후에는 저장 프로필과 연결된 데이터 소스가 변하지 않는다. `driverSelectVersion({versionId})` 후 `apply` 또는 `ok`가 승인 버전 ID와 일반 드라이버 설정을 한 번의 저장 작업으로 적용한다. `driverResetChanges`와 `cancel`은 미적용 선택을 버린다. 선택한 버전에서 파일이나 Class를 다시 편집하면 기존의 새 JAR 승인 경로를 사용한다. 버전 목록의 이름·ID·클래스패스가 다른 창에서 바뀌면 적용 전에 거부한다.

승인 버전 변경 후 기존 사용자 JDBC 데이터 소스의 드라이버 상태는 `changed`가 되며, 연결 전 해당 소스의 재지정·Test가 필요하다. 이전 승인 버전으로 되돌려 소스에 고정된 ID와 지문이 다시 일치하면 상태가 `ready`가 된다. 설정 저장소를 새 `createJdbcProfiles` 인스턴스에서 열어 선택된 버전과 일반 설정의 지속성을 소스 시험으로 확인했다.

승인된 다른 버전을 초안에서 Test할 때에는 저장된 현재 버전 대신 그 승인 버전의 JAR 지문을 검사해 실행한다. 새 JAR 승인 창을 다시 열지 않는다. 드라이버 버전 변경과 연결된 데이터 소스 재지정을 한 번에 Apply하면 이전 버전의 Test 증명을 잘못 재사용할 수 있으므로 저장 전에 조합을 거절한다. 드라이버 변경을 따로 Apply한 뒤 데이터 소스를 다시 Test해야 한다. 이 사전 검사는 부분 저장을 막으며 원래 초안은 유지한다.

51개 문서상 공급자 중 이 전이가 특정 공급자의 새 연결 지원을 추가하지는 않는다. 중앙 공급자별 제한 경로 8개, 별도 경로 1개, 공급자별 경로가 없는 42개의 구분은 [공급자 원장](datagrip-provider-source-matrix-063.json)을 따른다. 예를 들어 Trino는 Drivers 목록에 보이지만 중앙 Test나 버전 전이가 가능한 공급자로 표시하지 않는다.

검증: `node --test test/custom-driver-version-dialog.test.js test/custom-driver-dialog-session.test.js test/custom-jdbc-source-dialog-session.test.js test/custom-jdbc-source-adapter.test.js test/jdbc.test.js` **28/28**, Workbench **229/229**. 가짜 승인 JAR 기록을 이용한 저장소·세션·화면 소스 검증이다. 실제 JDBC 서버 연결, 원본 DataGrip과 Rocketbrain 설치본의 같은 화면·입력 대조, 기본 제공 드라이버 다운로드·Native Library Path·Advanced JVM 속성은 이번 검증에 포함되지 않았다.
