# IntelliJ 복제 후 하위 모듈 Git 루트 추적

2026-12-04. [IntelliJ IDEA의 Git 복제 안내](https://www.jetbrains.com/help/idea/set-up-a-git-repository.html)는 복제 시 하위 모듈도 받아 프로젝트 루트로 등록한다고 설명한다. 0.59의 기본 복제 옵션을 고친 뒤, 0.60 소스 후보에서는 초기화된 중첩 하위 모듈을 Git 도구창과 Settings > Version Control > Directory Mappings의 기본 Git 루트 목록에 포함한다.

`.gitmodules`에 등록된 상대 경로만 읽고, 작업공간 내부의 실제 Git 루트인지 확인한다. 초기화되지 않았거나 바깥으로 빠지는 경로는 제외한다. 사용자가 Directory Mappings를 저장한 프로젝트에서는 명시적으로 선택한 Git 루트와 Ignore 목록을 우선한다. 로컬 Git 저장소의 2단계 중첩 하위 모듈, 명시적 매핑, Ignore, 초기화 해제, 바깥 경로를 검사했다.

이 검사는 **VCS 루트 인식**의 소스 범위다. IntelliJ의 프로젝트 모듈·소스 루트 등록, 원본 프로그램과 설치본 화면의 배치 및 실제 클릭 검증은 여전히 별도 작업이다.
