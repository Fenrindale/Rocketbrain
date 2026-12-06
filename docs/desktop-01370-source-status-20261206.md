# Desktop 0.137.0 소스 상태

2026-12-06. 내장 확장 0.288.0. [0.136.0](desktop-01360-source-status-20261206.md) 이후 IntelliJ 파일 형식 연결 화면의 진입 경로를 추가하고 IDEA·DataGrip 공식 문서의 후속 화면 흐름을 다시 대조했다. 원본과 Rocketbrain 설치본을 같은 상태·입력으로 비교한 결과는 아직 없다.

## 구현과 요구사항

- [파일 형식 연결](desktop-01370-file-type-association-source.md): Project의 알 수 없는 파일 열기와 우클릭, `File > File Properties > Associate with File Type…`, `Settings > Editor > File Types`에서 패턴·처리 방식 선택, Apply·Cancel·재열기를 연결했다. 현재 설정 목록은 Rocketbrain이 관리하는 사용자 패턴만 보여 준다. 네이티브 파일 열기·외부 링크의 자동 진입과 임의 내용 판별, 원본 UI 배치는 남아 있다.
- [DataGrip 후속 화면 원장](datagrip-visual-flow-review-137.md): 공식 문서 50개를 30개 흐름으로 중복 제거했다. 앞선 원장의 7개 그룹을 빼고 이번에 23개 흐름을 추가 검토했다.
- [IntelliJ 후속 화면 원장](idea-visual-flow-review-137.md): 기존 후보에서 앞선 원장과 P0 직접 중복을 빼고 30개 흐름을 추가 검토했다. 두 원장 모두 공식 문서·정적 소스 판단이며 원본 설치본 관찰이 아니다. 정식 분모 증가는 **0**이다.

## 검증 상태

0.137 통합 Project·파일 연결 소스 시험 **40/40**, Workbench 시험 **355/355**, 확장 빌드, 두 원장 생성 검사와 0.135 기준 P0 소스 원장 검사가 통과했다. [VSIX·Windows 격리 설치 후보](desktop-01370-package-candidate-20261206.md)의 내용·해시를 확인했다. 전체 오프라인 시험은 공개 CI에서 별도로 확인한다. Windows 잠금 해제 **완료 통지 전**이라 원본·설치본에 화면 입력을 보내지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 기존 216행 분류 **구현 182·부분 16·미구현 6·호스트 제공 12**는 제품 동등성 수치가 아니다.

[동일 입력 계획](ui-paired-next-input-plan-137.md)은 공개 파일 형식 표본의 팝업·메뉴·Settings·재열기와 [0.136의 Java 선언·비교·충돌 계획](ui-paired-next-input-plan-136.md)을 구분한다. 원본 화면은 Craft Anything CLI로 관찰하고 기업 프로젝트·자격 증명이 보이는 화면은 캡처하지 않는다.
