# DataGrip 데이터 소스 템플릿 소스 범위 (2026-12-04)

DataGrip 2026.3의 MySQL·MariaDB 연결창에서 `Save as Template`가 General·Options·SSH/SSL·Schemas·Advanced 탭의 오른쪽에 있는 위치는 [Craft Anything CLI 관찰](datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md)로 확인했다. 원본 버튼을 누른 뒤의 실제 창 전환·초점·취소 결과는 아직 관찰하지 않았다. [DataGrip 2026.3 공식 문서](https://www.jetbrains.com/help/datagrip/2026.3/data-source-templates.html)는 이름 입력 대화창, 왼쪽 Data Source Templates 목록, 선택한 템플릿에서 `Create Data Source`, General·Advanced 설정 복사와 User·Password 제외, JetBrains Account 저장을 설명한다.

이번 소스 변경은 중앙 `Data Sources and Drivers`의 원래 탭 오른쪽 버튼에서 `Save Data Source as Template` 이름 창을 연다. 내부 Cancel은 창만 닫고, 내부 OK는 왼쪽 `Data Source Templates`에 초안을 추가한다. 외부 Apply·OK는 템플릿을 로컬 전역 상태에 저장하고 외부 Cancel은 저장 전 초안을 버린다. 템플릿을 선택해 `Create Data Source`를 누르면 새 연결 초안이 Data Sources 목록으로 이동한다. 새 초안은 User가 비어 있고 Password·기존 비밀번호 저장 기간을 이어받지 않는다. 템플릿 삭제도 외부 Apply 전까지 보류한다.

저장되는 필드는 지원 공급자별 General 연결 설정과 현재 Advanced에 있는 로컬 JDBC JAR 위치로 제한했다. `No auth` 선택은 복사하지만 Options·SSH/SSL·Schemas·Comment·외부 인증 자격 설정은 복사하지 않는다. JDBC URL에 사용자나 비밀번호가 포함된 것으로 확인되면 템플릿 저장을 거절한다. 템플릿 원장에는 비밀번호 자체를 저장하지 않으며 테스트에서 저장된 상태를 검사한다.

Rocketbrain의 템플릿은 **이 설치 환경의 로컬 전역 상태**에만 저장된다. JetBrains Account 로그인과 설치본 간 동기화는 구현되지 않았다. 원본의 템플릿 상세 필드 편집 결과와 계정 간 이동은 아직 관찰·검증되지 않았다. 따라서 이 변경을 DataGrip 템플릿 전체 동등성으로 세지 않는다.

검증 대상은 `test/data-source-templates.test.js`, `test/desktop-workbench.test.js`의 집중 시험, 확장 빌드와 공개 감사다. 잠금 해제 후 원본을 Craft Anything CLI로 실제 클릭해 이름 창·목록·재사용·취소의 입력 결과를 기록하고, Rocketbrain 설치본에서 같은 위치의 버튼을 눌러 비교해야 한다.
