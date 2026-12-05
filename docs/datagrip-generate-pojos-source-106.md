# DataGrip Generate 소스 연결 범위

2026-12-05. 기준은 DataGrip 2026.3의 [Generate code](https://www.jetbrains.com/help/datagrip/2026.3/generating-code.html)다. 원본 설치본이나 Rocketbrain 설치본에 새 화면 입력을 보내지 않았다.

2026-12-06 다중 선택 소스 경로를 추가했다. 설치본 입력 검증 상태는 그대로다.

DataGrip 모드 SQL 편집기의 `Code > Generate…`를 기존 `Alt+Insert` SQL 생성 선택창에 연결했다. 같은 SQL 파일에서 두 입력은 동일한 선택 항목을 보여 준다. 연결된 콘솔 또는 실제 DB 객체 소스가 없으면 데이터베이스 대상 생성 항목은 표시하지 않고, 다른 파일이나 임의의 활성 DB를 생성 대상으로 삼지 않는다. 탐색기의 `Alt+Insert`는 기존 `New` 메뉴로 유지한다.

MySQL/MariaDB Database Explorer의 **현재 메타데이터가 있는 테이블 또는 뷰** 우클릭 메뉴에 `Tools > Scripted Extensions > Generate POJOs.groovy`를 둔다. 단일 선택의 기존 흐름을 유지한다. 다중 선택은 최대 32개 같은 현재 데이터 소스의 테이블·뷰를 받으며, 한 번 출력 폴더를 선택하고 모든 파일의 내용 미리보기와 `Create` 확인을 보여 준다. 같은 Java 파일명으로 바뀌는 선택과 출력 폴더의 기존 파일은 쓰기 전에 거부한다. 폴더 선택·확인을 취소하면 파일을 쓰지 않는다. 연결·객체 메타데이터가 중간에 바뀌면 생성을 거부한다. 일부 파일을 쓴 뒤 소스나 파일 시스템이 바뀌면 생성한 파일 목록과 실패 파일을 반환하고 경고를 표시한다. 이미 쓴 파일은 자동으로 삭제하지 않는다.

출력 클래스명은 테이블·뷰 이름의 단어를 PascalCase로, 필드명은 열 이름을 camelCase로 바꾼다. Java 예약어 필드와 Windows 예약 파일명으로 바뀌는 클래스명에는 `_`를 붙이고, 두 열이 같은 Java 필드명으로 바뀌면 거부한다. **package 선언은 넣지 않는다.** 폴더만으로 Java package를 추론하지 않는다. 정수는 null을 표현할 수 있는 래퍼 타입을 쓰며 부호 없는 정수는 값을 담을 수 있는 더 큰 타입을 선택한다. `BIGINT UNSIGNED`는 `java.math.BigInteger`, `DECIMAL`은 `java.math.BigDecimal`, 날짜·시간은 표준 Java 타입, 문자·JSON은 `java.lang.String`, 바이너리는 `byte[]`로 매핑한다. 공간 타입과 알 수 없는 공급자 타입은 `java.lang.Object`다. 표준 참조 타입을 정규화된 이름으로 써서 테이블 이름이 `String`이나 `Integer`여도 필드 타입을 가리지 않는다. 필드마다 getter·setter를 생성하며 JPA 어노테이션은 붙이지 않는다.

원본 Groovy 스크립트의 패키지 선택·다중 선택 결과 화면·공급자별 특수 타입·완전한 출력 형식, 원본 메뉴 위치와 설치본 동작은 아직 대조하지 않았다. 이 범위는 전체 DataGrip 생성 기능이나 1:1 출력 동등성의 완료 판정이 아니다. 소스 빌드와 POJO 모델·탐색기·Code 메뉴 집중 시험으로 확인한다.
