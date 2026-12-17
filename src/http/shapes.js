'use strict';

// The requests that Add to HTTP Client… puts into a file, as snippets with fields for what has to be filled in.

const address = path => `\${1|http,https|}://\${2:localhost:8080}/\${3:${path}}`;
const part = (name, more, value) => `--\${4:border}\nContent-Disposition: form-data; name="\${5:${name}}"${more}\n\n${value}\n--\${4:border}--`;
const SHAPES = {
  get: `GET ${address('items')}?\${4:page}=\${5:1}\n\${6:Accept}: \${7:application/json}`,
  text: `POST ${address('items')}\nContent-Type: \${4:application/json}\n\n\${5:{\\}}`,
  parameters: `POST ${address('items')}\nContent-Type: application/x-www-form-urlencoded\n\n\${4:name} = \${5:value} &\n\${6:color} = \${7:blue}`,
  'text-field': `POST ${address('items')}\nContent-Type: multipart/form-data; boundary=\${4:border}\n\n${part('note', '', '${6:text}')}`,
  'file-field': `POST ${address('items')}\nContent-Type: multipart/form-data; boundary=\${4:border}\n\n${part('file', '; filename="${6:data.txt}"', '< ./${7:data.txt}')}`,
  graphql: `GRAPHQL ${address('graphql')}\n\nquery \${4:Items}(\\$\${5:count}: \${6:Int}) {\n  \${7:items}(first: \\$\${5:count}) {\n    \${8:id}\n  }\n}\n\n{\n  "\${5:count}": \${9:10}\n}`,
  websocket: `WEBSOCKET \${1|ws,wss|}://\${2:localhost:8080}/\${3:socket}\nContent-Type: application/json\n\n\${4:{ "say": "hello" \\}}\n===\n\${5:{ "say": "anyone there?" \\}}\n=== wait-for-server\n\${6:{ "say": "bye" \\}}`,
};
const shapeText = shape => SHAPES[shape];

module.exports = { SHAPES, shapeText };
