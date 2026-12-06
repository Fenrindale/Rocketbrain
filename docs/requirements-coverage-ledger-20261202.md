# 요구사항 전수 원장

2026-12-06의 [P0 화면 001–023 소스 재대조](p0-source-recheck-001-023-135.json)와 [024–046 재대조](p0-source-recheck-024-046-135.json)는 0.134 소스 기준으로 우선 화면 **46개·322관문**의 진입·표면·결과 경로와 결손을 기록한다. 화면 23개에는 제한된 소스 경로가 있고 23개는 주요 경로가 부분 상태다. [DataGrip 공급자 51계열 재대조](datagrip-provider-depth-recheck-135.json)는 전용 중앙 경로 12개, MongoDB 별도 경로 1개, Basic 사용자 JDBC 설정 진입 21개, 이름별 설정 경로가 없는 Complete 17개로 나눈다. 이후 Basic Add 진입과 DataGrip 새 프로젝트 취소 뒤 새 빈 폴더 제거를 소스에서 수정했다. Basic 설정 진입은 해당 공급자의 연결·탐색·SQL·그리드 완성을 뜻하지 않으며, 창 열기 거부 뒤의 전역 프로젝트 신뢰 상태 복구도 남아 있다. 이 소스 대조·수정은 원본·설치본 같은 입력을 대신하지 않는다. 수락 관문은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**이며 기본 기능 216개·작업 흐름 184개·선택 화면 46개의 서로 다른 분모도 유지한다.

2026-12-06 [Desktop 0.124.0 소스 작업](desktop-01240-source-status-20261206.md)은 Enterprise Clone 로그인, SQL Type Info, 제한된 Workspace Data Source를 연결했다. [선정 키맵 400행의 설치 파일 정적 감사](keymap-installed-01230-source-audit.md)와 [Data Editor 설정 34행의 저장소 대조](datagrip-data-editor-viewer-repo-audit-124.md)는 새 설치본 입력 수락을 추가하지 않는다. 원본·설치본 같은 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**이고 Data Editor 후보는 별도 **0/238**이다. 기존 216행·184흐름 분모는 유지한다.

2026-12-05 [생성 연결표](workflow-screen-traceability-050.json)를 재검사한 현재 작업 흐름 분류는 선택 화면 연결 **22개**, 제한된 소스 근거만 있는 흐름 **24개**, 화면/흐름 소스 연결 미정리 **138개**다. 이전 회차의 7·155 수치는 아래의 당시 기록이다. 원본·설치본 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.

0.78 [작업 흐름 소스 연결 재감사](workflow-screen-traceability-050.md)에서 정적 근거가 확인된 P1 흐름 다섯 개를 별도 오버레이에 기록했다. 기본 기능 **216개**, 작업 흐름 **184개**, 선택 화면 **46개·322관문**의 분모는 바뀌지 않았다. 흐름 연결은 선택 화면 22개·제한된 소스 7개·미정리 155개다. 원본·설치본 동일 입력 수락은 화면 **0/322**, 공급자 연결 **0/357**이다.

0.74 [Java 선언 이동 선택 화면 계약](p0-screen-contracts-round9-20261204.md)을 추가해 당시 분모는 기본 기능 216개, 작업 흐름 184개, 선택 화면 46개·322관문, 서로 다른 요구 단위 446개였다. P0 흐름의 선택 화면 미연결은 0개다. 당시 [흐름 연결표](workflow-screen-traceability-050.json)는 화면 연결 22개·직접 소스 2개·미정리 160개로 분류했다. 이 변화는 요구사항 등록이며 원본·Rocketbrain 설치본 동일 조건 완료는 화면 **0/322**, 공급자 연결 **0/357**이다. 아래 숫자는 각 당시 원장 범위다.

0.70 [Java 선언 이동 작업 흐름](workflow-discoveries-068.json)을 `IDEA-015`에서 분리해 등록했다. 현재 분모는 기본 기능 216개, 작업 흐름 184개, 선택 화면 45개·315관문, 서로 다른 요구 단위 445개다. 선언 이동은 [P0 화면 후보](workflow-screen-candidates-068.json)만 있고 선택 화면 계약은 아직 없다. 따라서 P0 흐름 1개가 선택 화면 미연결이며, 흐름 전체 연결은 선택 화면 21개·직접 소스 2개·미정리 161개다. 원본·Rocketbrain 설치본 동일 조건 완료는 화면 0/315, 공급자 연결 0/357이다.

0.68 [공식 문서 역대조](requirements-crosswalk-068.md)에서 IntelliJ 프로젝트 분석과 DataGrip 사용자 JDBC 드라이버 관리의 독립 작업 흐름 2개를 추가해 현재 분모는 기본 기능 216개, 작업 흐름 183개, 선택 화면 45개·315관문이다. 원본·Rocketbrain 설치본 동일 조건 완료는 화면 0/315, 공급자 연결 0/357이다. 아래의 181개 언급은 각 기록 당시의 분모다.

0.66 [설치 후보](desktop-0660-package-candidate-20261204.md)는 선택 화면 `P0-SCREEN-034`의 DataGrip Directory Mappings Add·Edit·Remove·Ignore를 Settings Apply/Cancel 흐름으로 연결했다. 전체 오프라인 소스 시험은 3,402건 중 통과 3,088건·건너뜀 314건·실패 0건이고 격리 설치물 해시와 GitHub CI 8/8을 확인했다. 원본·설치본 동일 입력 수락은 **0/315**, 공급자 연결 수락은 **0/357**이다. 아래 과거 버전 기록은 그 시점의 범위다.

0.61 [통합 설치 후보](desktop-0610-package-candidate-20261204.md)는 VSIX 41개 파일·CRC, Windows 설치 파일·패키지 영수증·설치본 번들 해시와 시험 설치의 셸 격리를 확인했다. 관련 소스 시험 293건과 실제 JDT LS 중첩 모듈 시험 1건이 통과했다. 원본·설치본 동일 조건 화면 입력은 아직 없어 선택 화면 **0/315**, 공급자 연결 **0/357**을 유지한다.

0.61 [기존 소스 복수 모듈 후보](idea-existing-sources-multimodule-061-source.md)는 일반 Java 소스의 중첩 루트·모듈별 JAR 탐지, 물리적 폴더별 JDT 모듈 생성, 출력 폴더와 Add SDK를 연결했다. 실제 JDT LS에서 두 모듈·소스 루트·공용 JAR의 클래스패스를 확인했지만 임의 Merge/Split·별도 메타데이터 위치·프레임워크·원본/설치본 화면은 남아 있어 **0/315**를 유지한다.

0.61 [DataGrip 프로젝트 열기·신뢰 소스 후보](datagrip-project-open-trust-061-source.md)는 New/Open/Recent의 Trust Project·Safe Mode·Don't Open과 System Settings의 Open project in 정책을 연결했다. Clone은 앞서 검토한 신뢰 상태를 다시 읽어 확인한다. 원본·설치본 동일 조건 검사는 아직 없으므로 선택 화면 **0/315**를 유지한다.

0.60 통합 소스는 Clone 뒤 새 창에서 Java 가져오기 상태를 이어받아 신뢰, 엔진 설정, 모델 재검토, 재시도, 중단을 Java Projects에 표시한다. 초기화된 중첩 하위 모듈은 Git 도구창과 Directory Mappings의 기본 VCS 루트로 발견한다. 프로젝트 모듈 등록은 별개다. 관련 소스 시험 210건과 확장 빌드가 통과했으나 원본 IntelliJ/DataGrip 설치본과 Rocketbrain 설치본의 동일 입력 비교는 아직 없다. 선택 화면 0/315, 공급자 연결 0/357을 유지한다. 가져오기 관련 P0 화면 8개의 동일 조건 수락도 0/56관문이다.

0.60 [IntelliJ Clone 하위 모듈 기본 동작 재점검](idea-clone-submodule-fidelity-060-source.md)은 공식 2026.3 문서에 맞춰 기본 하위 모듈 자동 복제를 복원하고 메인 화면의 별도 선택 항목을 제거했다. 원본 오류 화면·하위 모듈 프로젝트 루트 등록과 Rocketbrain 설치본은 미검증이라 선택 화면 **0/315**를 유지한다.

0.59 [통합 설치 후보](desktop-0590-package-candidate-20261204.md)는 VSIX 파일·CRC, 별도 경로 설치와 Workbench·내장 확장 해시, 전체 오프라인 시험 3,348건 중 통과 3,035건·건너뜀 313건·실패 0건을 확인했다. 원본·설치본의 같은 화면 입력은 잠금 해제 후 대조하므로 선택 화면 **0/315**, 공급자 연결 **0/357**을 유지한다.

0.59 [설정 가져오기 수동 재진입 소스](manual-settings-import-059-source.md)는 `P0-SCREEN-031/032`의 첫 실행 완료 뒤 `File > Manage IDE Settings > Import Settings…`에서 기존 선택 가져오기를 다시 여는 경로를 추가했다. 취소·모드 전환은 완료 값을 바꾸지 않으며, 원본·설치본 같은 화면 입력 수락은 **0/315**를 유지한다.

0.59 [Enterprise Clone 하위 모듈·계정 인증 소스 후보](idea-enterprise-clone-submodules-059-source.md)는 본 저장소 복제와 하위 모듈 복제를 분리해 후자를 명시적으로 선택하게 하고, 계정 토큰이 없을 때 다른 Git 자격 증명으로 넘어가지 않게 한다. 접근 불가 하위 모듈·토큰 부재를 소유한 표본으로 시험했다. 원본·설치본 동일 조건 수락이 없어 선택 화면 **0/315**, 공급자 연결 **0/357**을 유지한다.

0.59 [Java 라이브러리 소스 안의 정의 이동](java-library-definition-059-source.md)은 `IDEA-015/048`의 JDT 가상 문서에서 Java 언어 지정·정의 공급자 경로를 추가했다. 실제 JDT LS에서 라이브러리 메서드의 `jdt://contents` 선언 응답을 확인했지만, 원본·설치본 Ctrl+클릭 및 사용자 프로필 실패 재현은 남아 있다. 선택 화면 **0/315**, 공급자 연결 **0/357**을 유지한다.

0.58 [통합 설치 후보](desktop-0580-package-candidate-20261204.md)는 격리 설치와 Workbench·내장 확장 해시, 전체 오프라인 시험 3,343건 중 통과 3,030건·건너뜀 313건·실패 0건을 확인했다. 화면 입력·원본 동일 조건 수락이 없어 선택 화면 **0/315**, 공급자 연결 **0/357**을 유지한다.

0.58 [IntelliJ 프로젝트 가져오기 재점검](idea-import-gap-review-058.md)은 공식 2026.3 문서의 Open/Clone/외부 모델/일반 소스 마법사와 현재 소스를 대조했다. Enterprise 인증→복제→신뢰→모델 동기화→Ctrl+클릭 및 마법사의 페이지·취소·재시작은 설치본 동일 조건 수락 0건으로 남긴다.

0.58 [DataGrip 프로젝트별 중앙 데이터 소스 기록](datagrip-project-sources-058-source.md)은 `P0-SCREEN-032/033`의 `default`와 로컬 프로젝트에 중앙 프로필 기록 6개와 자격 증명 범위 1개 키의 소유·재시작 경로를 추가했다. 기존 작업공간 값은 최초 진입에 복사하되 MySQL/MariaDB 암호는 프로젝트별로 재입력을 요구한다. 프로젝트 전환 취소·손상 파일·다른 창의 오래된 쓰기 거부를 헤드리스로 시험했다. 원본 DataGrip 프로젝트 파일 형식, UI 배치와 설치본 입력은 여전히 수락하지 않았으므로 화면 **0/315**, 공급자 **0/357**을 유지한다.

0.57 [통합 설치 후보](desktop-0570-package-candidate-20261204.md)는 격리 설치와 번들 해시, 전체 오프라인 시험 및 코드 커밋의 Windows CI까지 확인했다. 화면 조작·원본 동일 조건 수락이 없어 선택 화면 **0/315**, 공급자 연결 **0/357**을 유지한다.

0.57 [H2 중앙 데이터 소스 후보](h2-central-provider-source-057.md)는 `DG-VENDOR-15`의 연결·탐색기·SQL·읽기 결과·메타데이터에 제한된 소스 경로를 추가했다. 실제 H2 2.2.224 JDBC 드라이버와 소유 Embedded/loopback TCP/URL only 파일 DB로 Test→Apply→탐색→SELECT를 확인했다. In-memory는 지속 세션 작업자가 없어 비활성화했고, Embedded 파일 해시 변경 시 재승인을 요구한다. 원본 DataGrip과 Rocketbrain 설치본 동일 조건 입력은 진행하지 않았으며 공급자 수락 **0/357**을 유지한다. [51계열 단계 원장](datagrip-provider-source-matrix-057.json).

0.57 [DataGrip 기본 프로젝트 첨부 목록 소스](datagrip-default-project-057-source.md)은 `P0-SCREEN-032/033`에 기본 Files 트리·파일 기반 첨부·Detach·새 인스턴스 복원의 제한 경로를 추가한다. 데이터 소스 프로젝트 소유권, 원본 `default`의 실제 수명, 설치본 화면·입력은 미검증이다. 선택 화면 **45개·315관문, 동일 조건 완료 0/315**를 유지한다.

0.56 [DataGrip 가상 default VCS 후보](datagrip-default-vcs-056-source.md)는 폴더 없는 첫 실행 완료 상태에서 Alt+Backtick의 안내·New/Open Project 경로를 추가했다. 폴더 없는 Enable/Git 초기화는 차단한다. 원본 `default`의 디스크 수명과 실제 팝업, Rocketbrain 설치본 키 입력은 아직 관찰하지 않았으므로 선택 화면 **45개·315관문, 설치본 완료 0/315**는 그대로다.

0.56 [JetBrains 설정 가져오기 소스 후보](first-run-jetbrains-exported-style-056.md)는 `BOTH-WF-FIRST-RUN-001`과 `P0-SCREEN-031/032`의 JetBrains 선택이 안내 문구로 끝나던 경로를 내보낸 EditorConfig의 명시적 선택·항목별 미리보기·적용으로 넓혔다. 설치된 이전 IDE의 자동 탐색과 설정 ZIP 전체 가져오기는 아직 없다. 화면 동일 조건 수락 **0/315**는 그대로다.

0.55 [기존 프로젝트 외부 모델 소스 연결](idea-external-model-import-source-055.md)은 `IDEA-WF-MODEL-IMPORT-001`의 Maven·Gradle·Eclipse 선택을 실제 신뢰·창 선택·JDT 동기화 경로로 넘기고, Clone에서 연 Java 프로젝트의 보류·재시도 상태를 Java Projects에 연결했다. 복수 모델의 명시적 선택과 파일 변경을 소스 시험으로 확인했다. 원본·Rocketbrain 설치본 동일 조건 완료는 화면 **0/315**, 공급자 **0/357** 그대로다.

0.55 [DataGrip 첫 실행 소스 후보](datagrip-first-run-055-source.md)는 `P0-SCREEN-032`의 Java·DataGrip 설정 완료를 분리하고, 빈 Database 창의 `default` 가상 프로젝트 문맥과 Welcome 표면을 연결한다. 기존 완료 프로필은 유지한다. 이전 DataGrip 설정 선택과 파일 기반 기본 프로젝트는 남아 있으며 원본·설치본 동일 조건 완료는 **0/315** 그대로다.

후속 소스 복구는 편집기 설정 적용 성공 뒤 첫 실행 완료 값 저장에 실패한 경우, 설정을 재적용하지 않고 저장 재시도 또는 이번 세션 계속하기를 제공한다. 합성 검사를 추가했으며 원본·설치본 동일 조건 완료 수는 올리지 않는다.

0.55 소스 후보에서 IntelliJ `P0-SCREEN-043`의 Alt+Backtick 팝업 진입을 제한적으로 추가했다. DataGrip 독립 VCS 후보도 같은 키의 별도 모드에서 활성화 대화창과 선택 폴더 Git 초기화로 연결했지만, 매핑 Edit/Remove/Ignore·공유 설정 알림·원본 위치 대조는 남아 있다. 소스 시험은 [범위 문서](vcs-operations-source-055.md)에 기록했다. 선택 화면 45개·315관문, DataGrip 별도 후보와 설치본 완료 0/315는 바꾸지 않는다.

0.54 [화면별 소스 판정](p0-source-round9-050.md)의 제품 경계를 다시 확인했다. `P0-SCREEN-043`은 **IntelliJ IDEA**의 VCS 활성화·Directory Mappings 계약이다. 앞서 이 항목의 부분 구현 근거로 적은 DataGrip 전용 매핑을 제외하고 Java 모드의 Git 활성화·매핑·Git/Commit 결과 경로를 따로 추가했다. 원본의 일부 진입·팝업·알림은 남아 있어 소스 판정은 부분 구현이며, 전체 45개는 제한 경로 13개·부분 경로 31개·경로 없음 1개다. DataGrip의 독립 VCS 설정은 [별도 후보](datagrip-vcs-mapping-candidate-054.json)에 일곱 관문으로 기록하고 정식 분모에는 더하지 않았다. 당시 [원본 관찰 색인](p0-original-evidence-index-054.json)에서는 선택 화면 45개 중 20개에 범위를 한정한 원본 관찰 문서를 연결하고 25개는 미연결로 남겼다. 문서 연결은 일곱 관문 전체나 Rocketbrain 동등성 검증이 아니다. 원본·Rocketbrain 설치본 동일 조건 완료는 화면 **0/315**, 공급자 **0/357** 그대로다.

0.53 [남은 141개 흐름의 계열 분류](workflow-family-census-053.md)와 [키맵 재감사](keymap-parity-census-053.md)는 요구사항 대기열을 보강했다. 후보 계열은 정식 화면 수락이 아니며 20개 화면 연결·2개 소스 전용·159개 미정리라는 기존 분류, 설치본 화면 **0/315**, 공급자 연결 **0/357**, 현재 설치본의 요약표 키 입력·결과 **0/400**을 유지한다.

0.52 [미정리 18개 흐름의 화면 계약 후보](workflow-screen-candidates-052.md)는 14개 새 화면과 기존 후보 연결 3개에 일곱 관문을 적었다. 원본·Rocketbrain 설치본 입력은 미관찰이고 선택 화면 45개·315관문 및 완료 0/315는 그대로다. 181개 전체의 화면 연결 분류도 후보를 정식 계약으로 채택하기 전까지 변경하지 않는다.

0.52 [가져오기 흐름 재감사](import-parity-audit-052.md)는 원본 직접 관찰, 공식 설명, Rocketbrain 소스와 과거 설치본 결과를 분리했다. 외부 모델의 `Project from Existing Sources`, 두 제품 첫 실행 설정, Enterprise Clone 이후 열기·신뢰·모델·탐색, DataGrip Clone 뒤 프로젝트/Attach/매핑에 직접 관찰·구현 공백이 남아 있다. 검수 질문을 추가했지만 원본·설치본 같은 조건 완료 수는 올리지 않는다.

0.51 소스 후보는 `P0-SCREEN-038`의 [제한된 JUnit 5 Create Test](create-test-source-051.md)와 `P0-SCREEN-034`의 [DataGrip Clone 후 새 프로젝트·기존 프로젝트 유지·Files Attach·명시적 Git Add](datagrip-clone-attach-051-source.md)를 연결했다. DataGrip 매핑의 Edit/Remove/Ignore·일괄 Apply/Cancel은 아직 없다. [화면별 소스 판정](p0-source-round9-050.md)은 갱신했으나 원본·설치본의 같은 조건 완료는 **0/315**, 공급자 연결은 **0/357** 그대로다.

0.50 [작업 흐름과 화면 계약의 명시적 연결 감사](workflow-screen-traceability-050.md)는 181개 흐름 가운데 20개만 선택된 45개 화면 계약에 직접 연결된 것을 확인했다. 다른 2개는 흐름 단위 소스 근거만 있고 159개는 선택 화면 계약·직접 소스 근거를 아직 정리하지 못했다. 이는 기능 미구현 계수가 아니며 [추가 화면 후보 3개](workflow-screen-proposals-050.json)는 canonical 45개·315관문에 포함하지 않는다. 원본·설치본 동일 조건 완료는 계속 **0/315**다.

0.50 [선택 화면의 소스 재감사](p0-source-round9-050.md)는 45개 화면을 제한 경로 13개, 부분 경로 31개, 해당 화면 경로 없음 1개, 미평가 0개로 구분했으나, 0.54에서 043번의 다른 제품 소스 근거를 제거하고 Java 전용 경로로 다시 판정했다. 집계 수가 같아도 근거는 다르다. 이는 소스 판정이며 설치본의 동일 조건 완료 수를 올리지 않는다. [키맵 추가 문맥 감사](java-hierarchy-keymap-050-source.md)는 공식 Windows 요약 밖 후보 34개 중 제한된 소스 경로 15개, 미확인 19개로 바로잡았지만 설치본 키 입력 재생은 0개다.

0.50 [Oracle 제한 조회 콘솔](oracle-readonly-console-source-050.md)은 중앙 프로필의 관찰된 일반 테이블에서 단순 SELECT와 읽기 전용 결과 표시를 소스로 연결한다. [갱신된 51계열 단계 원장](datagrip-provider-source-matrix-050.json)은 Oracle의 SQL·결과 단계를 제한된 소스 경로로 표시하지만 실제 Oracle 서버·원본 DataGrip·Rocketbrain 설치본의 같은 입력 결과가 없으므로 공급자 동일 조건 검증은 **0/357**이다.

0.49 [DB 공급자 소스 경로 감사](datagrip-provider-source-matrix-049.md)는 공식 51개 계열을 연결·탐색기·SQL·결과 그리드·메타데이터 단계로 나눴다. 중앙의 제한된 경로 6계열, 별도 흐름 2계열, 공급자 전용 경로 없음 43계열이다. 단계별 소스 존재는 원본과 같은 동작이나 설치본 연결 성공이 아니므로 공급자 동일 조건 일곱 관문은 **0/357**로 유지한다. [Java Ctrl+클릭 사용자 프로필 조사](java-ctrl-click-profile-forensics-20261203.md)도 실패 원인을 확정하지 못했으며 0.38 설치본 사용자 세션과 새 후보의 직접 입력 대조가 남아 있다.

`IDEA-WF-VCS-CLONE-001`의 [Enterprise 계정 전환 소스 후보](idea-enterprise-account-switch-source-048.md)는 서버·탭 전환 중 늦은 로그인·목록 응답을 버리고 이전 계정의 토큰·저장소 선택을 지운다. 합성 화면 시험은 통과했지만 원본·Rocketbrain 설치본에서 같은 서버·프로젝트를 직접 입력하지 않았으므로 관련 일곱 관문의 완료 수를 올리지 않는다.

0.48 요구사항 감사에서 [P0 화면 계약 7개](p0-screen-contracts-round7-20261203.md)에 이어 [8개](p0-screen-contracts-round8-20261203.md)를 공식 2026.3 도움말과 기존 흐름의 수용 문장으로 추가했다. 현재 원장은 **216개 기준 기능 주제, 181개 작업 흐름, 선택된 P0 화면 45개·315관문**이다. 서로 다른 종류의 원장 항목은 442개이며 전체 제품 기능 수를 뜻하지 않는다. P0 작업 흐름 19개 각각에 적어도 한 개의 선택 화면 계약이 연결됐다. 181개 전체 흐름의 화면 전수조사 완료를 뜻하지는 않는다. 51종 공급자×7개 연결 관문 357칸과 기존 적용성 204칸은 별도다. 새로운 여덟 화면의 원본/설치본 같은 조건 완료 관문은 0/56, 선택 화면 전체는 **0/315**, 공급자 연결 관문은 **0/357**이다. 이하 0.47까지의 과거 문단에 나오는 30개·210관문·427항목은 그 시점의 기록이다.

0.47 통합 소스의 [SQLite 중앙 셀 편집 후보](sqlite-central-cell-edit-source-047.md)는 지원되는 테이블의 한 셀 검토·커밋·같은 탭 재조회를 연결했다. 공식 런타임의 소유 임시 파일에서 실제 변경과 외부 변경 충돌 거부를 확인했지만 원본·설치본 GUI 입력은 없다. SQLite 공급자 일곱 관문과 화면 동등성의 완료 수는 올리지 않는다.

0.47 분리 소스의 [Code·Refactor·Build·Tools 상단 메뉴 후보](jetbrains-top-menus-047-source.md)는 Java·DataGrip 모드에 현재 등록된 명령의 메뉴 진입점을 연결한다. 원본의 전체 항목·조건·팝업과 설치본 입력은 아직 대조하지 않았으므로 `P0-SCREEN-020` 및 관련 기능·흐름의 설치본 완료 관문은 0으로 유지한다.

0.47 통합 소스의 [SQL Server 카탈로그·콘솔 후보](sqlserver-catalog-source-047-20261203.md)는 제한된 Default TCP 프로필의 탐색기·테이블 조회·콘솔 `Ctrl+Enter`·하단 결과를 연결했다. 모의 어댑터 시험과 worker 컴파일 근거이며 실제 SQL Server 접속과 원본·설치본의 같은 조건 입력은 없다. `DG-PROV-CONNECT-019`의 일곱 관문과 설치본 완료 수는 올리지 않는다.

공개 저장소의 `node scripts/check-requirements-coverage-census.mjs`는 공개 `docs/reference-requirements-20261201.json`으로 216개 기준 ID·순서를 검사한다. 로컬에 초기 조사 원본 `research/feature-matrix/feature-matrix.json`이 있으면 같은 비교를 추가로 수행한다. 해당 로컬 파일 없이도 공개 저장소의 원장 검사가 통과하는 것을 확인했다.

0.46 통합 소스의 [SQLite 중앙 테이블 후보](sqlite-central-table-source-047.md)는 저장된 파일 연결의 탐색기 테이블·뷰를 읽기 전용 중앙 데이터 탭에 연결하고, SQLite 소스·객체의 F4 경로를 추가했다. 소유한 실제 SQLite 파일과 소스 테스트·번들 빌드로 확인했다. 제한된 셀 편집은 아직 별도 경로이며 원본·설치본의 동일 조건 화면 검수도 남아 있으므로 기존 기능·흐름·화면·공급자 분모와 완료 관문 수는 바꾸지 않는다.

0.46 통합 소스의 [PostgreSQL 중앙 데이터 탭 후보](postgresql-central-object-tab-source-047.md)는 탐색기 테이블·뷰·구체화 뷰의 두 번 클릭과 F4를 중앙 읽기 전용 탭에 연결한다. 소스 시험과 빌드 근거이며 원본·설치본의 동일 조건 GUI 검수와 새 실서버 탭 입력은 남았다. 설치본 완료 관문 수와 공급자 51종의 분모·완료 수는 바꾸지 않는다.

0.46 분리 작업 브랜치의 [PostgreSQL 탐색기 데이터 결과 소스 후보](postgresql-explorer-result-source-046.md)는 승인 프로필의 테이블·뷰 행에서 읽기 전용 SQL 결과 패널까지 연결하고, 승인된 테이블의 기존 제한적 셀 편집 진입 버튼을 붙였다. 소유한 PostgreSQL 17.12 임시 서버와 pgJDBC 42.7.15에서 중앙 Test·Apply→탐색기→콘솔→결과 두 행과 기존 제한적 그리드 편집을 CLI 시험으로 확인했다. 원본·Rocketbrain 설치본의 동일 조건 GUI 검수는 남아 있으므로 공급자 51종·일곱 연결 관문 및 완료 건수는 바꾸지 않는다.

0.45.0 [격리 설치 후보](desktop-0450-package-candidate-20261203.md)는 통합 소스와 Java main gutter 코어 패치를 묶어 만들었지만 원본·Rocketbrain 설치본의 같은 조건 클릭·입력 검수 전이다. 기존 설치본 완료 관문은 그대로 0개다.

0.46 분리 작업 브랜치의 [Java main gutter 코어 소스 후보](java-main-gutter-core-046-source.md)는 JDT가 확인한 main 줄 표식과 Code OSS 여백 클릭 Run·Debug 메뉴를 내장 확장에 연결했다. pinned 소스·번들 패치와 소스 시험 근거이며 원본·설치본의 같은 조건 클릭 검수가 아니므로 완료 관문 수를 올리지 않는다.

0.45 [통합 소스 후보](desktop-045-source-integration.md)는 기존 Java 소스 생성, Settings·Keymap/Data Editor, 업데이트 발견, Java Run·Debug 문맥 메뉴, Spring Services 실행 프로세스 연결을 합쳤다. 소스·JDT·MySQL 일부 검증과 설치본 동등성은 구분하며, 설치본 동일 조건 완료 관문은 0이다.

0.45 분리 브랜치의 [Settings·Keymap·Data Editor 소스 후보](settings-keymap-data-editor-045-source.md)는 현재 단축키의 검색·추가·변경·삭제·충돌 검토와 MySQL·MariaDB 신규 테이블 조회 행 수 설정을 실제 서비스에 연결했다. Menus and Toolbars·Advanced의 항목 편집, 사용자 키맵 스킴 관리, Data Editor의 다른 옵션과 원본/설치본 같은 조건 입력은 남아 있다. 이번 소스 테스트는 `P0-SCREEN-020`의 설치본 완료 관문으로 세지 않는다. 216개 기능·181개 흐름·30개 화면·51개 공급자의 분모 및 완료 수는 그대로다.

0.46 분리 브랜치의 [Menus and Toolbars 소스 후보](settings-menus-toolbar-046-source.md)는 Settings의 해당 페이지와 상단 도구막대 오른쪽 클릭에서 Java·Database·공통 도구막대 버튼 편집을 연결했다. Add/Remove/Move/Edit Icon/Restore 초안, Apply/Cancel/OK, 저장 실패 후 재시도와 새 창 복원을 소스 테스트로 확인했다. Main Menu 편집과 원본의 정확한 팝업·전체 동작 목록은 남아 있고 원본/설치본 같은 조건 관찰도 하지 않았다. `P0-SCREEN-020` 설치본 완료 관문과 기존 분모·완료 수는 그대로다.

0.47 분리 브랜치의 [Main Menu View 소스 후보](settings-main-menu-view-047-source.md)는 Settings > Menus and Toolbars에서 Main Menu > View와 View > Appearance 직접 항목의 Add/Remove/Move/Restore 초안, Apply/Cancel/OK, 저장 실패 및 새 창 복원을 MenuRegistry 결과와 명령 실행으로 확인했다. 다른 Main Menu 그룹·세부 팝업·아이콘 편집과 원본/설치본 입력 비교는 남아 있다. 이 소스 후보는 `P0-SCREEN-020` 설치본 완료 관문으로 계산하지 않으며 216개 기능·181개 흐름·30개 화면·51개 공급자의 분모 및 완료 수는 그대로다.

후속 [0.47 Main Menu 그룹 소스 후보](settings-main-menu-groups-047-source.md)는 현재 등록된 최상위 메뉴와 하위 메뉴의 실제 MenuRegistry 항목까지 편집 범위를 넓혔다. 모드에 따라 일시적으로 사라지는 명령의 저장값을 유지하고, 다른 메뉴로 추가한 동작의 실행과 재시작 복원을 소스 시험으로 확인했다. 원본 팝업 세부 구조와 없는 IntelliJ 메뉴·동작, 설치본 직접 입력 비교는 남아 있으며 `P0-SCREEN-020`의 완료 관문과 분모는 그대로다.

0.45 분리 작업 브랜치의 [Desktop 업데이트 자동 발견 소스 후보](desktop-update-discovery-045-source.md)는 GitHub 릴리스 검사 후 새 버전 알림과 확인 주기를 추가한다. 실제 설치본에서 알림·다운로드·취소·설치를 누른 근거가 아니므로 기존 완료 관문 수는 올리지 않는다.
0.45 분리 작업 브랜치의 [Java 소스 실행 진입점 소스 점검](java-run-entry-source-045.md)은 편집기 문맥 메뉴 Run·Debug를 실제 Java 컨텍스트 실행 명령에 연결했다. main gutter 아이콘과 팝업은 아직 없고, 원본·설치본의 같은 조건 검수를 하지 않았으므로 기존 완료 관문 수를 올리지 않는다.

0.45 분리 작업의 [Spring Services 프로세스 연결 소스 후보](spring-services-pid-link-045-source.md)는 관리형 Java 실행 PID와 로컬 Actuator 수신 포트 소유 PID가 일치할 때만 관찰 결과를 해당 서비스에 표시한다. 원본·설치본의 같은 조건 대조가 없으므로 `P0-SCREEN-021`의 완료 관문 수는 올리지 않는다.

0.44 분리 작업 브랜치의 [SQLite·SQL Server·Oracle 중앙 연결 소스 후보](datagrip-provider-source-044-integration.md)는 세 공급자의 일부 기본 입력·시험·프로필·탐색기 경로만 추가한다. 원본과 설치본의 같은 조건 검수, 실서버 확인, SQL Server·Oracle 콘솔·그리드는 남아 있다. 기존 원장의 기능·작업 흐름·화면·공급자 분모와 설치본 완료 관문 수는 바꾸지 않는다.

0.43 작업 소스는 [가져오기 첫 분기](idea-existing-sources-first-step-043.md)와 [일반 소스 구성 초안](idea-existing-sources-configuration-043.md), [빈 DataGrip Home 진입](datagrip-home-entry-043-source.md), [중앙 테이블 직접 편집과 단축키](desktop-0430-source-status-20261203.md), 탐색기 단일 제목을 보완했다. [화면별 재검수 목록](ui-flow-census-043-source-audit-20261203.md)과 [전역 Ctrl+클릭 실패 감사](java-ctrl-click-global-failure-audit-20261203.md)에 남은 차이를 기록했다. 이는 기존 216개 기능 행의 설치본 완료 상태를 올리는 근거가 아니다. 0.43 설치본과 원본의 동일 조건 검수가 끝나기 전까지 완주 관문 수는 0으로 유지한다.

후속 [원본 IntelliJ 재시작 관찰](idea-project-window-active-tab-followup-20261203.md)은 분리 Project Window와 활성 Alpha.java 탭의 동시 복원을 확인했다. Rocketbrain 0.42 최종4 설치본은 Java Setup 자동 표시를 작업공간 첫 실행 한 번으로 제한한 뒤 분리 Project Window와 활성 pom.xml 탭 복원을 확인했다. 프로젝트와 엔진 조건이 달라 동일 조건 완주로 계산하지 않는다. 최종4의 MySQL·MariaDB 중앙 테이블 편집 결과와 앞선 0.42 후보의 대형 Java 프로젝트 Ctrl+클릭 표본은 [설치 후보 검사](desktop-0420-package-verification-20261203.md)에 버전별로 분리했다.

2026-12-03 갱신한 [기계 판독 원장 매니페스트](requirements-coverage-ledger-20261202.json)은 서로 다른 세 단위를 분리한다. `sections`의 각 `shards` 경로가 실제 항목을 담고, 매니페스트에는 항목 수·바이트 수·SHA-256이 기록된다. 기존 기능표 **216행**은 기능 단위다. 보충 요구사항 **15개**와 IntelliJ 공식 문서에서 새로 식별한 124개, DataGrip에서 새로 식별한 42개는 **독립 워크플로 그룹 181개**다. 선택된 P0 화면 계약은 [가져오기·중앙 DB 설정 다섯 화면 추가](p0-screen-contracts-round6-20261203.md)로 **30개·210관문**이다. 화면 계약은 관련 기능·워크플로의 특정 진입, 화면 또는 결과를 검수하며 기능 수에 더하지 않는다. `relatedWorkflowGroupIds`는 연결 관계일 뿐 흐름 전체를 검증했다는 뜻이 아니다. IntelliJ 후보 134개 중 10개는 기존 가져오기/첫 실행 흐름의 변형 또는 검수 관문이므로 원래 ID를 `mergedAliases`에 보존했다. 따라서 216, 181, 30을 합친 **427개**는 서로 다른 종류의 원장 항목 수일 뿐 제품 기능 완료율의 분모가 아니다.

0.42 작업에서 원본 IntelliJ Project의 다섯 **View Mode**와 원본 DataGrip의 테이블 중앙 데이터 탭 위치를 직접 확인했다. 0.42 소스에는 Project 분리 창과 MySQL·MariaDB 중앙 테이블 탭·초안 복원을 추가했다. [0.42 설치 후보 검사](desktop-0420-package-verification-20261203.md)에서 다섯 View Mode 입력·Window의 Alt+F4와 재시작, 소유 MySQL·MariaDB의 중앙 탭 편집·초안 복원·커밋·하단 SQL 결과를 확인했다. 이후 [같은 소유 MySQL 서버의 원본·Rocketbrain 편집 비교](datagrip-central-table-live-pair-20261203.md)에서 양쪽 서버 행 변경을 확인했지만 편집 입력과 툴바·Files 배치 차이가 남았다. 기존 화면 `P0-SCREEN-001`·`010`·`004`는 이 두 흐름의 전체 수명을 따로 다루지 않으므로 [화면 계약 보완 후보 두 개](requirements-0420-screen-candidates.md)를 적었다. **후보는 정식 30개 화면·210관문이나 216개 기능에 더하지 않았고**, 같은 조건의 양쪽 완주 관문은 여전히 0개다.

각 항목에는 원본 자료 파일과 공식 문서 URL을 보존했다. 신규 IntelliJ 후보는 공식 문서 본문 해시와 7관문 수락 문장을, DataGrip 후보는 공식 URL과 7관문 수락 문장을 싣는다. 화면 계약은 각 원본 문서의 일곱 문장을 그대로 연결하고 기존 기능 ID에 매핑했다. 기존 **216행 전부**와 보충 **15개 전부**에 공식 문서 근거와 일곱 관문을 추가했다. [IntelliJ 상세 계약](idea-baseline-detailed-contracts-20261202.json), [DataGrip 상세 계약](datagrip-baseline-detailed-contracts-20261202.json), [공통 보충 계약](both-products-baseline-detailed-contracts-20261202.json), [DataGrip 보충 계약](datagrip-supplemental-baseline-detailed-contracts-20261202.json)을 원천으로 사용한다. 이 231개는 `documented-acceptance-pending-installed-comparison`이며 설치본 대조 완료를 뜻하지 않는다. 원본 제품을 직접 조작해 화면·입력·결과를 확정하는 작업은 별도로 남아 있다.

과거 `IDEA-WF-IMPORT-001`은 [분해 근거](requirements-missing-workflow-proposals-20261203.md)에 따라 로컬 Open, 외부 모델 가져오기, 기존 소스에서 생성, New Project, VCS Clone의 다섯 항목으로 **대체됐다**. 이 과거 ID는 매니페스트의 `supersededWorkflowIds`에만 있고 작업 흐름 수에 포함되지 않는다. 관련 병합 별칭은 각 새 항목으로 재배정했다. `IDEA-OFFICIAL-GAP-025`는 두 마법사 분기에 걸쳐 적용되며, 공통 후속 관문 `IDEA-OFFICIAL-GAP-032`는 다섯 항목 모두에 적용된다. DataGrip의 Git 복제·클라우드 계정 검색·데이터 소스 템플릿·DDL 매핑 네 흐름도 각각 독립 계약으로 추가했다.

설치본 관찰은 [관찰 오버레이](requirements-observations-20261202.json)의 `observations` 배열에 canonical ID·채널·관문별로 기록한다. 채널은 `referenceInstalled`, `rocketbrainInstalled`, `pairedSameConditions`이며 상태가 `observed`·`failed`·`blocked`·`not-applicable`이면 `evidence.version`, `fixtureId`, `recordPath`가 필수다. 생성기는 이를 `currentVerification`과 `currentEvidence`에 병합한다. JSON에서 `currentVerification: "not-observed"`는 세 채널의 일곱 관문 모두 미관찰이라는 축약형이며, 검사기는 전체 관문으로 복원한다. 동일 조건 완주 `observed`에는 양쪽 `observed`와 같은 `fixtureId`가 필요하고, 비교 실패 `failed`에도 양쪽 시도와 같은 `fixtureId`가 필요하다. **현재 완주 관문은 양쪽 모두 0개**다. IntelliJ 단일 POM의 신뢰 창은 촬영하고 [키보드 취소·신뢰·안전 모드 결과](idea-trust-cli-input-observation-20261203.md)를 관찰했으나 로컬 Open의 모델·JDK·동기화와 모든 취소 분기를 끝내지 못해 `IDEA-WF-LOCAL-OPEN-001`의 팝업·입력 관문은 `blocked`로 남긴다. DataGrip의 [PostgreSQL 빠른 진입·설정 창·전체 공급자 메뉴](datagrip-postgresql-data-source-dialog-observation-20261203.md)는 직접 열고 닫았지만 File 메뉴·기존 소스·Test/Apply 결과와 다른 공급자 분기를 끝내지 못해 `DG-WF-DATASOURCES-001` 진입·팝업 관문은 `blocked`다. 새 `P0-SCREEN-026`~`030`은 공식 문서 기반 수용 계약이며 이 제한적 관찰을 완료 관문으로 올리지 않는다. `P0-SCREEN-009`는 Query Console 관리 화면 계약이며 데이터 소스 진입 증거와 분리한다. 과거 IntelliJ 일부 화면에서 기록한 관문 11개는 `historicalEvidence`에만 남기며, 현재 설치본의 동일 조건 완주로 계산하지 않는다.

DB 공급자 51종은 연결·탐색기·질의·그리드의 **204개 적용성 칸**으로 분리했다. 공식 2026.3 공급자 목록의 연결 51칸과 [29개 전용 공급자 문서 조사](datagrip-provider-article-scan-20261203.json)의 탐색기·질의·그리드 87칸, 합계 **138칸**이 `documented-applicable`이다. 전용 문서 목록에 없는 22종의 나머지 **66칸**은 `undetermined`다. [기존 공급자별 직접 근거](datagrip-provider-stage-evidence-20261202.json)의 21칸은 이 87칸에 포함된다. Couchbase Query Service·Redis·Vertica 문서는 그리드 보기 경로만 설명하므로 편집 가능으로 판정하지 않는다. 다른 문서의 보기·편집 문구도 모든 개체의 쓰기 가능성을 보장하지 않는다. 적용성은 Rocketbrain 구현 상태나 설치본 검증을 뜻하지 않는다. 공급자별 단계 관찰은 같은 관찰 오버레이의 `providerObservations`에 기록한다.

별도 `providerConnectionContracts`에는 [공급자별 연결 계약 원천](datagrip-provider-connection-contracts-20261203.json)의 안정 ID **51개와 일곱 수용 칸씩 357칸**을 넣었다. 이는 위 427개 이종 항목이나 204개 적용성 칸에 더하지 않는다. [공식 문서 대조 제안](datagrip-provider-specific-census-proposal-20261203.md)의 분기를 `documentedVariantKeys`로 기록했고, [P0 일곱 공급자](datagrip-p0-connection-branches-20261203.md)는 전용·공통 공식 문서의 Connection type·인증·드라이버·URL·파일/TNS·SSH/SSL·암호 보관 요구사항을 별도로 구조화했다. 이 문서 근거는 설치본의 조건부 컨트롤·오류·취소·보존 결과를 증명하지 않는다. 나머지 공급자의 완전한 필드·기본값과 Basic Support 22종의 개별 인증·URL·드라이버 세부 정보도 미확정이다. [세 Basic 공급자의 원본 UI 관찰 준비](datagrip-basic-original-ui-observation-prep-20261203.md), [Athena 메뉴 관찰의 차단 범위](datagrip-basic-athena-original-ui-observation-20261203.md), [Ignite·Trino 연결창 시도의 차단 범위](datagrip-basic-ignite-trino-original-ui-attempt-20261203.md)를 분리했다. Athena는 원본 `entryPoint`·`dialogOrPopup` 두 칸, Ignite·Trino는 각 `entryPoint`만 `blocked`다. 세 공급자의 연결창은 아직 미관찰이다. 따라서 공급자별 일곱 관문을 **완전히 문서화한 계약은 0/51개**이며 원본·Rocketbrain 설치본의 동일 조건 완료는 **0/357칸**이다. 원본 공급자 설정 화면과 결과를 직접 관찰하고 사용 가능한 일회용 서버·파일·계정에서 비교해야 한다. 관찰은 `providerConnectionObservations` 배열의 ID·관문·채널·증거로만 올린다.

[P1 열두 공급자 연결 분기](datagrip-p1-connection-branches-20261203.md)는 공식 연결 유형 **36개·180개 검수 질문**을 구조화했다. [P2 열 공급자](datagrip-p2-connection-branches-20261203.md)의 28개 모드·140개 질문과 P0 19개 모드를 합치면 상세 문서 범위는 **29/51 공급자·83개 모드**다. [Basic Support 22개 공급자의 공통 절차](datagrip-basic-provider-connection-procedures-20261203.md)는 각 공급자에 다섯 검수 질문을 두되, 문서가 공급자별 Connection type·인증·URL을 열거하지 않으므로 상세 모드에 더하지 않는다. Vertica URL only의 User·Password 실제 표시와 결과 그리드 편집 가능 여부도 설치본 검수 대상으로 남아 있다. 이 수치는 357개 동일 조건 관문의 완료 건수를 늘리지 않는다.

51개는 공식 문서의 **DB 계열** 수이며 메뉴 항목 수가 아니다. 원본 DataGrip 빈 Home에서 Complete Support **31행**과 `Other`의 Basic Support **23행**을 직접 본 순서로 [메뉴 오버레이](datagrip-provider-menu-overlay-20261203.json)에 기록했다. Amazon Aurora MySQL과 Azure Synapse Analytics는 각각 MySQL·Azure SQL Database 계열의 별도 진입 변형이다. `Couchbase Server`와 공식 `Couchbase Query Service`의 관계는 설정창을 열어 확인하기 전까지 별칭 **후보**다. `Other`의 `InfluxDB`는 공식 Basic 22계열 밖의 메뉴 행으로만 확인했고 공급자 ID·연결 기능을 부여하지 않았다. 메뉴 표시와 51×7 연결 계약은 공급자별 설정창·결과 수용을 뜻하지 않는다. [원본 Complete 관찰](datagrip-provider-menu-cli-observation-20261203.md) · [원본 Other 관찰](datagrip-other-submenu-cli-observation-20261203.md) · `node scripts/check-datagrip-provider-menu-overlay.mjs`로 표기·순서·계열 링크를 검사한다.

`node scripts/check-requirements-coverage-census.mjs`는 매니페스트와 모든 조각을 읽고 해시·크기·순서·항목 수·조각별 1 MiB 제한을 확인한 뒤 원본 자료에서 생성한 전체 원장과 다시 비교한다. ID 중복, 134개 IntelliJ 후보의 독립/병합 귀속, 30×7 화면 계약, 명시된 화면↔canonical 작업 흐름 링크, 51×4 공급자 칸, 공급자별 51×7 연결 칸과 직접 관찰 상태를 검사한다. 공급자 원천은 `node scripts/generate-provider-connection-source.mjs`로 제안·공급자 목록에서 재생성하고 `--check`로 원천 일치를 확인한다. 원본 자료가 바뀌면 `node scripts/build-requirements-coverage-ledger.mjs`로 매니페스트와 조각을 다시 만든다. 전체 원장을 한 JSON 문서로 읽으려면 `node scripts/build-requirements-coverage-ledger.mjs --assemble`을 사용한다. 검사기를 통과하지 않은 조각 하나만 읽어 완료 상태로 해석하지 않는다. 다음 검수는 원본 IntelliJ/DataGrip과 Rocketbrain 설치본에서 같은 프로젝트·DB·상태로 P0 화면 계약과 공급자별 연결 화면을 실제 입력하고 결과를 기록하는 것이다.
