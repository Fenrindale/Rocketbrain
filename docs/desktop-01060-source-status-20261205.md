# Desktop 0.106.0 소스 상태

2026-12-05. 내장 확장 0.257.0. 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 같은 입력을 대조한 결과가 아닌 소스 후보 상태다.

| 범위 | 이번 소스 연결 | 남은 확인 |
| --- | --- | --- |
| DataGrip Code > Generate | SQL 편집기 메뉴를 기존 `Alt+Insert` 생성 선택창과 연결했다. 일반 SQL 파일에서도 두 입력은 같은 선택 항목을 보여 준다. [상세 범위](datagrip-generate-pojos-source-106.md) | 원본 팝업의 위치·항목·순서, 언어·객체별 생성 계약과 격리 설치본 입력 비교. |
| DataGrip Generate POJOs.groovy | 탐색기 테이블·뷰의 `Tools > Scripted Extensions`에 단일 객체 Java 파일 생성 경로를 연결했다. 출력 폴더 선택·미리보기·Create와 취소, 메타데이터 재확인, 기존 파일 보호를 포함한다. Java 표준 타입 및 Windows 예약 파일명 충돌을 보정했다. | 원본 Groovy 출력 형식·다중 선택·패키지·특수 타입, 실제 설치본 메뉴·파일 결과 비교. |
| 화면 후보 재대조 | [별도 DataGrip 화면 6개](datagrip-six-screen-source-delta-106.md)의 소스 판정은 제한된 전용 경로 **3·부분 1·전용 경로 미발견 2**로 갱신했다. 기존 25개 화면 후보는 **12·9·4**를 유지한다. | 여섯 화면과 기존 25개 후보를 원본·격리 설치본에서 직접 대조한다. |
| 공식 요구사항 조사 | IntelliJ 2026.3 고유 본문 검토를 [465/1,275](idea-official-body-review-overlay-110.md)로 늘렸다. DataGrip 기존 557개 본문 원장 중 직접 요구사항 URL이 없던 474개에서 [70개](datagrip-requirement-link-proposals-108.md)를 다시 대조하고 기존 항목 연결 및 별도 후보를 기록했다. | IntelliJ 810개, DataGrip 404개의 미대조 문서와 원본 화면 관찰. 제안 연결은 216행 기능표 상태를 자동으로 올리지 않는다. |

로컬 전체 오프라인 시험 **3,848건 중 3,531 통과·317 건너뜀·0 실패**다. 이 실행은 Java 타입·Windows 파일명·메뉴 입력 보정 전에 시작했으며, 보정 후 생성·탐색기·메뉴 집중 시험 **39/39**, 실제 JDK 25 컴파일을 다시 확인했다. 소유한 일회용 **MySQL 8.4.13·MariaDB 11.4.8**의 `INFORMATION_SCHEMA`에서 `audit_probe` 열 3개씩 읽어 각각 `AuditProbe.java`로 바꾸는 데이터 경로 시험이 통과했다. 확장 빌드·공개 파일 감사와 [VSIX·Windows 설치 파일·격리 설치본 해시](desktop-01060-package-candidate-20261205.md) 검사도 통과했다. [최종 소스 커밋의 공개 CI](https://github.com/Fenrindale/Rocketbrain/actions/runs/47486895388)는 **10/10 통과**했고 Windows 오프라인 두 작업은 각각 **3,473 통과·346 건너뜀·0 실패**였다. 이 결과는 설치본의 실제 입력 수락이 아니다.

216행 기능표 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지하며 전체 제품 완성률이 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. DataGrip 추가 25개 화면 후보 **0/25**, 별도 여섯 화면 **0/6**이다. Windows 등록 설치본은 0.59.0이다. 사용자의 잠금 해제 알림 전에는 원본·Rocketbrain 앱에 새 입력을 보내지 않는다.
