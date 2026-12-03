# DataGrip 51개 계열: 0.50 소스 경로 갱신

[0.49 기준 원장](datagrip-provider-source-matrix-049.md)의 51개 계열과 연결·탐색기·SQL·결과 표·메타데이터 다섯 단계를 유지했다. [0.50 기계 원장](datagrip-provider-source-matrix-050.json)은 **Oracle 한 계열의 SQL과 결과 표 단계만** `bounded-source`로 바꾼다. Oracle의 현재 범위는 관찰된 일반 테이블의 단순 열 SELECT, 읽기 전용 하단 결과와 테이블 데이터 탭이다. 조건식·조인·함수·뷰·셀 편집·일반 스크립트 실행은 포함하지 않는다. 나머지 50계열의 소스 판정과 공급자 전용 경로가 없는 43계열은 그대로다.

51개는 공식 Data sources 목록의 DBMS 공급자 계열(Complete 29, Basic 22)만 센다. DDL 데이터 소스, 클라우드 변형, 사용자 정의 JDBC 드라이버와 각각의 설정·인증 흐름은 이 분모 밖이며 별도 화면·기능 계약으로 추적해야 한다. `bounded-source`는 제한된 소스 경로를 뜻하며 실서버 연결이나 원본·설치본 동등성의 증거가 아니다.

`node scripts/provider-source-matrix-049.mjs --check`와 `node scripts/provider-source-matrix-050.mjs --check`로 각 시점의 원장을 확인한다. 소스 경로가 있어도 원본 DataGrip과 Rocketbrain 설치본의 같은 조건 연결 검증은 **0/357관문**이다. [Oracle 구현·시험 범위](oracle-readonly-console-source-050.md)를 함께 읽어야 한다.
