# Desktop 0.107.0 소스 상태

2026-12-05. 내장 확장 0.258.0. 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 같은 입력을 대조한 결과가 아닌 소스 후보 상태다.

| 범위 | 이번 소스 연결 | 남은 확인 |
| --- | --- | --- |
| DataGrip Notifications | Database 모드의 하단 버튼·`View > Tool Windows > Notifications`가 현재 세션의 알림 목록을 연다. 행별·전체 지우기와 `Settings > Appearance & Behavior > Notifications`의 풍선 표시·위치를 Apply/Cancel로 편집한다. [상세 범위](datagrip-notifications-source-107.md) | 원본 버튼 위치·도킹·읽지 않음·Suggestions·이벤트 그룹별 Popup/Tool Window/Sound 설정, 설치본 입력 비교. |
| 추가 화면 후보 재대조 | [별도 DataGrip 화면 6개](datagrip-six-screen-source-delta-107.md)의 소스 판정은 제한된 전용 경로 **4·부분 0·전용 경로 미발견 2**다. 기존 25개 후보는 **12·9·4**를 유지한다. | 여섯 화면과 기존 25개 후보를 원본·격리 설치본에서 직접 대조한다. |
| Java Ctrl+클릭·Enterprise 가져오기 | [등록본·격리본·최근 로그 읽기 전용 조사](java-enterprise-user-blockers-readonly-audit-107.md)에서 등록 0.59.0과 격리 0.106.0의 Java 제스처 코드 차이를 확인했다. 권한 있는 Enterprise 시험 사본도 별도 D: 작업 경로에 가져왔다. | 사용자의 실제 실패 원인과 원본·등록본·새 격리본의 동일 입력 결과. 비밀값과 비공개 저장소 이름은 공개 원장에 넣지 않는다. |
| 공식 요구사항 조사 | IntelliJ 2026.3 고유 본문 검토를 [585/1,275](idea-official-body-review-overlay-113.md)로, DataGrip의 직접 요구사항 URL이 없던 474개 주제 중 재대조를 [187/474](datagrip-requirement-link-proposals-111.md)로 늘렸다. | IntelliJ 690개, DataGrip 287개의 미대조 문서와 원본 화면 관찰. 제안 연결은 216행 기능표 상태를 자동으로 올리지 않는다. |

소스 검증은 Notifications Webview·Workbench 통합 시험 **301/301**, 확장 빌드·공개 파일 감사 통과다. [0.107.0 최종 공개 CI](https://github.com/Fenrindale/Rocketbrain/actions/runs/47489221047)는 **10/10 통과**했고 Windows 오프라인 두 작업은 각각 **3,477 통과·346 건너뜀·0 실패**였다. [VSIX·Windows 설치 파일·격리 설치본 해시](desktop-01070-package-candidate-20261205.md)는 서로 일치하지만 실제 화면 입력의 증거는 아니다.

216행 기능표 집계는 **구현 182·부분 16·미구현 6·호스트 제공 12**로 유지하며 전체 제품 완성률이 아니다. 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. DataGrip 추가 25개 화면 후보 **0/25**, 별도 여섯 화면 **0/6**이다. 등록 설치본은 0.59.0이다. 사용자의 잠금 해제 알림 전에는 원본·Rocketbrain 앱에 새 입력을 보내지 않는다.
