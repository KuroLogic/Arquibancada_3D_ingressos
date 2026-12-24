# Curuzu 360

Demonstração independente de bilheteria da Curuzu. Explore o estádio em 3D na vista aérea, a partir de quatro setores pela fachada da Av. Almirante Barroso, a partir do passeio junto ao gramado ou diante do monumento do Quarentinha. A bilheteria é simulada, sem cobrança. A interface usa o escudo, as cores e a tipografia do [portal do Paysandu](https://paysandu.com.br/home) como referência.

## Rodar no computador

O site usa HTML, CSS e JavaScript. O modelo, a fonte e as bibliotecas estão incluídos. Basta servir os arquivos por HTTP com Python 3.

1. Abra o terminal na pasta `Curuzu-360`.
2. No macOS ou Linux, execute:

   ```bash
   python3 -m http.server 8000
   ```

   No Windows, use:

   ```powershell
   py -m http.server 8000
   ```

3. Abra [http://localhost:8000](http://localhost:8000) em um navegador com WebGL 2. Use `Ctrl+C` no terminal para encerrar.

## Publicar no GitHub Pages

1. Crie um repositório público no GitHub.
2. Envie o **conteúdo** da pasta `Curuzu-360` para a branch `main`. O `index.html` e o arquivo vazio `.nojekyll` devem ficar na raiz, ao lado de `assets/` e `vendor/`.
3. Abra **Settings → Pages**. Em **Build and deployment**, selecione **Deploy from a branch**, escolha `main` e `/(root)`, depois clique em **Save**.
4. Quando a publicação terminar, abra o endereço exibido em **Settings → Pages**. Para um repositório chamado `curuzu-360`, o endereço terá o formato `https://SEU-USUARIO.github.io/curuzu-360/`.

No Mac, use `Cmd+Shift+.` no Finder para exibir `.nojekyll` ao fazer o envio manual. Os arquivos usam caminhos relativos para funcionar no subdiretório do GitHub Pages.

[Documentação do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Arquivos principais

| Arquivo | Função |
| --- | --- |
| `index.html` e `styles-revisao-2026.css` | Página e identidade visual |
| `app-revisao-2026.js` | Seleção de setores e bilheteria demonstrativa |
| `stadium-revisao-2026.js` | Carregamento do modelo e controle de câmera |
| `assets/curuzu-patio-chaco.glb` | Modelo 3D otimizado para o navegador |
| `modelos/Curuzu_Importado_2026.blend` | Cópia editável importada do GLB, com texturas incorporadas |
| `modelos/Estadio_Curuzu_Patio_Chaco_Aberto.blend` | Cena da versão anterior |
| `assets/Roboto-OFL.txt` | Licença da fonte Roboto incluída |
| `vendor/` | Three.js e decodificador Draco, com licenças |
| `scripts/exportar-curuzu.py` | Exportador exclusivo da versão anterior |

## Modelo atual

O site carrega diretamente o GLB de `Curuzu_para_o_site.zip`, com compressão Draco, texturas WebP e instâncias. A vista aérea e as posições das câmeras acompanham esse modelo. A cópia do Blender 5.3.1 foi gerada por importação do GLB e contém apenas os dados disponíveis nele. O pacote não incluiu o arquivo de autoria. O exportador antigo é incompatível com esta cena.

## Créditos e uso

Segundo o arquivo LEIA-ME do pacote, o estádio, o ônibus, a estátua e as árvores vêm do GOGOS2 Patch para PES 2021. Os murais usam recortes do Google Street View. Os quarteirões usam dados de [© contribuidores do OpenStreetMap](https://www.openstreetmap.org/copyright).

O pacote recomenda substituir os recortes por fotos próprias e confirmar as autorizações dos autores, do clube e dos artistas para uso dos modelos, das marcas e dos murais.
