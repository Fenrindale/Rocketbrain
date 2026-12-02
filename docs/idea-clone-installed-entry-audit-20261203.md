# Rocketbrain Clone 진입 설치본 대조 (2026-12-03)

0.36.0 격리 설치본의 빈 Home에서 `Clone` 버튼을 눌렀다. 중앙 `Clone Repository` 창은 열렸지만 `Repository URL` 탭의 `URL` 필드까지만 그려졌다. `Clone into`, 얕은 복제 설정, Clone·Cancel 버튼은 DOM에도 없었다. 파일 URL을 입력하면 렌더러에서 `ReferenceError: Cannot access 'cloneButton' before initialization`가 발생했고 복제를 진행할 수 없었다. 이 단계는 실제 GitHub Enterprise 접속 전이며, 사용자의 Enterprise 실패 원인 전체를 특정하지는 않는다.

재현은 개인 설정과 분리한 새 프로필, 일회용 로컬 bare Git 저장소, 설치본 `D:\Rocketbrain-CodeOSS\qa-install-0360-final\Rocketbrain.exe`로 수행했다. [CLI 설치본 하네스](../test/clone-installed.cjs)가 Home 버튼, 창 필드, 복제 뒤 열기·신뢰를 순서대로 입력한다. 실패 당시의 DOM·렌더러 오류·화면은 공개 저장소에서 제외된 `research/captures/clone-installed/clone-local-YMmqpI/`에 보관했다. 이 시험에서 Clone 이후 단계는 실행되지 않았다.

소스 Clone 창의 세 공급자 분기에서 입력 이벤트가 참조하는 `cloneButton`을 분기 끝에 선언하던 순서를 바꿨다. 버튼을 필드보다 먼저 만들고, 각 분기 끝에서 사용 가능 여부를 계산해 붙였다. 소스의 중앙 창 필드·취소 계약과 Enterprise 직접 URL 집중 테스트는 통과했지만, 아래의 0.37.0 설치본 재시험에서 별도 렌더 중단이 드러났다. 원본 IntelliJ와 같은 조건의 Clone 결과는 아직 비교하지 않았다.

0.37.0 격리 설치본 `D:\Rocketbrain-CodeOSS\qa-install-0370\Rocketbrain.exe`에서 다시 실행해도 URL 필드까지만 표시됐다. `research/captures/clone-installed-0370/clone-local-7LQqIg/`의 DOM 기록은 `Clone into`와 Clone·Cancel 버튼이 없음을 보여 준다. 같은 설치본을 재실행해 `research/captures/clone-installed-0370-probe/clone-local-zTLjdN/dialog-before-url.json`에 기록한 DOM 마크업 대입 검사는 `This document requires 'TrustedHTML' assignment`라는 TypeError를 반환했다. URL 필드 바로 다음 코드에서 폴더 버튼의 `innerHTML`에 문자열을 넣는 세 공급자 분기와 중단 위치가 일치한다. 렌더러 예외 수집 배열에는 오류가 없어서 해당 대입의 스택까지 직접 수집하지는 못했다.

세 분기의 폴더 아이콘을 DOM 노드 생성·`replaceChildren()`으로 바꿨다. 모의 DOM에서도 원시 `innerHTML` 대입을 거부하도록 만든 집중 시험에서 URL, 계정 없는 GitHub Enterprise, 연결된 계정의 저장소 화면이 끝까지 그려지고 목적지·취소 버튼이 있는 것을 확인했다. 빌드와 집중 3개 시험은 통과했다.

두 수정이 포함된 **최종 0.37.0 격리 설치본** `D:\Rocketbrain-CodeOSS\qa-install-0370-final\Rocketbrain.exe`에서 같은 CLI 하네스를 통과했다. 빈 Home의 Clone → Repository URL에서 일회용 로컬 bare Git 저장소를 복제하고, 복제 후 프로젝트 열기 확인, 신뢰 선택, Windows Java 가져오기 검토창의 Continue, 복제 폴더가 열린 상태까지 확인했다. `research/captures/clone-installed-0370-final/clone-local-5QUfPU/result.json`과 화면 기록이 증거다. 이때 Java 상태는 `configuration-required`였으므로 JDK 설정·Java 엔진 시작·프로젝트 모델 동기화까지 성공했다고 보지 않는다. 실제 GitHub Enterprise 인증·복제와 원본 IntelliJ의 동일 조건 UI·동작 대조도 아직 하지 않았다.
