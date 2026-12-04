# Desktop 0.97.0 소스 상태

2026-12-05. 내장 확장 0.248.0에 Java Implement/Override Methods, DataGrip Quick Lists, Git Tags의 범위 제한 작업 흐름을 연결했다. Java는 Code·Generate 메뉴와 Ctrl+I/Ctrl+O에서 JDT LS의 메서드 후보와 편집을 받아 리뷰 후 적용한다. 저장하지 않은 Java 버퍼의 내용도 유지한다. DataGrip Quick Lists는 Settings에서 목록을 편집·적용하고 Keymap에 등록된 목록을 번호 팝업으로 연다. Git Tags는 Git 메뉴와 Log에서 로컬 생성·조회·삭제와 확인을 거친 비강제 원격 전송을 제공한다. 각각의 세부 범위와 남은 동작은 [Java](java-implement-override-097.md)·[Quick Lists](datagrip-quick-lists-source-097.md)·[Git Tags](idea-official-gap-087-git-tags-097.md)에 기록했다.

전체 오프라인 소스 시험은 3,735개 가운데 3,420개 통과·315개 환경 조건으로 건너뜀·실패 0개였다. 통합 뒤 집중 시험은 실제 JDT LS의 Java 메서드 생성과 JDK 컴파일 6/6, 임시 Git 저장소와 bare 원격의 Git 도구창 8/8이 통과했다. 확장 빌드와 41개 파일 VSIX 내용·CRC 검사가 통과했다. 공개 커밋 `0ad493aa`의 GitHub Actions 8개도 모두 통과했다. 이 주기에는 원본·설치본 GUI 입력과 실제 DB 서버 시험을 새로 수행하지 않았다.

동결된 184개 작업 흐름 중 미확정 138개에 대한 소스 분류를 [P1 50개](p1-workflow-source-triage-096.md)와 [P2/P3 88개](p2-p3-workflow-source-triage-097.md)로 완료했다. P1은 범위 제한 경로 6·부분 경로 18·전용 경로 미발견 18·호스트 동작 미확인 8개다. P2/P3은 범위 제한 경로 0·부분 27·전용 경로 미발견 41·호스트 동작 미확인 20개다. [정확한 0.96.1 설치 패키지의 호스트 정적 감사](p1-packaged-host-static-audit-098.md)는 P1 호스트 미확인 8개에서 설정·명령 신호를 찾았지만 화면이나 실행 결과를 수락하지 않았다. 이 분류는 원본 제품 동등성이나 전체 완성률이 아니다.

216행 기능표의 현행 집계는 구현 182·부분 16·미구현 6·호스트 제공 12로 유지한다. 이 표는 전체 제품 목록이 아니다. Windows 등록 설치는 0.59.0이며, 0.97.0의 [격리 설치 후보](desktop-0970-package-candidate-20261205.md)는 파일 무결성을 확인했다. IntelliJ IDEA·DataGrip 원본과 Rocketbrain 설치본의 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 사용자 잠금 해제 알림 전 새 GUI 입력은 보내지 않았다.
