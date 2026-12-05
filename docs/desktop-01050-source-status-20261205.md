# Desktop 0.105.0 소스 상태

2026-12-05. 내장 확장 0.256.0. 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 같은 입력을 대조한 결과가 아닌 소스 후보 상태다.

| 범위 | 이번 소스 연결 | 남은 확인 |
| --- | --- | --- |
| DataGrip Code Folding | `Settings > Editor > General > Code Folding`에서 접기 화살표와 Java import 기본 접기를 초안으로 변경하고 Apply/Cancel에 연결했다. [상세 범위](datagrip-code-folding-source-105.md) | SQL별 기본 접기 범주와 하단 화살표, 원본·설치본 위치 및 다시 열기 비교. |
| DataGrip Scopes·TODO | `Settings > Appearance & Behavior > Scopes`에서 프로젝트별 이름 붙인 파일 범위를 저장하고 TODO Scope Based와 연결했다. 저장 경합, 보이지 않는 TODO 창의 재열기, 파일 탐색 상한을 처리했다. [상세 범위](datagrip-scopes-source-105.md) | 원본 Scope 표현식 전체, 파일 트리 편집, 공유와 설치본 동작 비교. |
| DataGrip File Colors | Scope별 로컬 색과 활성 파일 탭 배경을 연결했다. 32개 Scope 모두 선택할 수 있고 삭제된 Scope의 색 연결은 적용하지 않는다. [상세 범위](datagrip-file-colors-source-105.md) | Files 트리·검색·비활성 탭 색, VCS 공유, 원본 설정 흐름과 설치본 비교. |
| DataGrip Documentation | SQL 편집기 외에 탐색기의 실제 MySQL/MariaDB 테이블·뷰·열과 결과 그리드 단일 셀에서 Ctrl+Q·메뉴를 연결했다. [상세 범위](datagrip-sql-documentation-entries-source-105.md) | 원본 첫 팝업과 위치, 연관 행·복수 셀·전치 보기, 설치본 비교. |
| 공식 요구사항 조사 | 기존 DataGrip 공식 문서 **557개** 본문 검토 기록을 유지하고 요구사항 URL 직접 연결 **83개**를 [별도 원장](datagrip-official-topic-overlay-20261205.md)으로 확인했다. 8개 추가 화면 흐름을 대조해 **2개 중복·6개 별도 관찰 후보**로 [분류](datagrip-priority-screen-flow-dedupe-20261205.md)했다. | 행별 검토 범위 기록이 없는 59개 원장 항목을 보강하고, 여섯 흐름을 원본·설치본에서 관찰한다. |
| IntelliJ 공식 본문 | [추가 17개 고유 본문](idea-official-body-review-overlay-105.md)을 읽고 가져오기·신뢰·Java 탐색 요구사항에 연결했다. 누적 고유 검토 **325/1,275**다. Ctrl+hover 링크·툴팁과 Ctrl+클릭 이동을 별도 수락 단계로 기록했다. | 나머지 950개 본문과 실제 IntelliJ·Rocketbrain 동일 입력 비교. |

[DataGrip 25개 화면 후보 소스 판정](datagrip-ui-reference-source-delta-105.md)은 전용 경로 일부 **12**, 부분 **9**, 조사 범위에서 전용 경로 미발견 **4**다. 여섯 별도 관찰 후보를 25개 분모에 합산하지 않았다. 이 수치는 설치본 동등성 완료율이 아니다.

통합 집중 시험 **388/388**, 로컬 전체 오프라인 시험 **3,838건 중 3,521 통과·317 건너뜀·0 실패**, 이후 발견한 File Colors 범위 두 건의 수정 집중 시험 **5/5**, 확장 빌드와 공개 파일 감사가 통과했다. 전체 시험은 File Colors 마지막 보정 전에 시작했으므로 보정 경로는 별도 5개 시험으로 확인했다. [수정본 VSIX·Windows 설치 파일과 격리 설치본](desktop-01050-package-candidate-20261205.md)의 버전·해시도 확인했다. 공개 GitHub CI **10/10** 작업도 통과했으며 Windows 오프라인 시험은 **3,809건 중 3,463 통과·346 건너뜀·0 실패**다. 이 검사는 설치본의 실제 입력 수락이 아니다.

216행 기능표 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지하며 전체 제품 완성률이 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. DataGrip 추가 25개 화면 후보의 동일 입력 수락은 **0/25**다. Windows 등록 설치본은 0.59.0이다. 사용자의 잠금 해제 알림 전에는 원본·Rocketbrain 앱에 새 입력을 보내지 않는다.
