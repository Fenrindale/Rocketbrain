# DataGrip 공급자 51계열: 0.57 소스 경로

[0.50 단계 원장](datagrip-provider-source-matrix-050.md)의 분모와 다섯 단계를 유지하고 H2 한 계열의 제한된 중앙 경로를 [0.57 기계 원장](datagrip-provider-source-matrix-057.json)에 추가했다. 중앙 제한 경로 7계열, 별도 경로 2계열, 공급자 전용 소스 경로 없음 42계열이다. H2의 Remote, 기존 Embedded 파일, 제한된 URL only는 소유 DB와 JDBC 드라이버에서 실행됐다. In-memory와 임의 원격 호스트, 일반 SQL, 편집 그리드는 포함되지 않는다. [구현·시험 범위](h2-central-provider-source-057.md).

이 단계 표는 설치본 동등성이나 공급자 전체 지원을 뜻하지 않는다. 원본 DataGrip과 Rocketbrain 설치본의 같은 조건 연결 검증은 **0/357관문**이다. `node scripts/provider-source-matrix-057.mjs --check`로 이 스냅샷을 확인한다.
