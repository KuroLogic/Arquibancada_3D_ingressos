# Seleção acelerada em Rust/WebAssembly

O estádio usa Draco (WebAssembly) para decodificar a geometria GLB e Three.js/WebGL para renderizar. Este módulo Rust sem dependências filtra as caixas espaciais dos objetos estáticos, ordenando os candidatos do raio por distância. Three.js mantém a interseção exata, transparência e seleção dos setores. O módulo é carregado após a primeira imagem; se indisponível, a seleção original em JavaScript continua funcionando.

## Compilar e testar
Com Rust instalado, execute na raiz:
```sh
rustup target add wasm32-unknown-unknown
sh scripts/wasm/build.sh
node scripts/wasm/test.mjs
```
O artefato compilado é servido junto ao site estático. Não é necessário Rust no navegador ou em produção.
O teste compara 2.503 raios, incluindo transparência e bordas, com a seleção Three.js original e registra a mediana de cinco rodadas em uma cena sintética. Não é um benchmark de FPS do estádio.
