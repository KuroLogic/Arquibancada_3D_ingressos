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
| `modelos/Estadio_Curuzu_Patio_Chaco_Aberto.blend` | Cena editável do Blender |
| `assets/Roboto-OFL.txt` | Licença da fonte Roboto incluída |
| `vendor/` | Three.js e decodificador Draco, com licenças |
| `scripts/exportar-curuzu.py` | Exportador da cena editável para GLB |

Para reexportar o GLB, execute na pasta `Curuzu-360` com o Blender 5.3.1:

```sh
blender -b modelos/Estadio_Curuzu_Patio_Chaco_Aberto.blend \
  --python-exit-code 1 --python scripts/exportar-curuzu.py \
  -- assets/curuzu-patio-chaco.glb
```

## Referência do estádio

O modelo reúne o passeio perimetral, a mureta azul com painéis de vidro, as pinturas da fachada e a estátua do Quarentinha. As pinturas e a escultura são reconstituições visuais baseadas nas fotografias disponíveis. A posição exata do pedestal e algumas dimensões foram estimadas. Consulte o [panorama aéreo 360° da Curuzu](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=-1.4440771,-48.462883) e o [site do Paysandu](https://paysandu.com.br/home).

A revisão de 2026 traz o Portão P12 no encontro da avenida com o Chaco, as coberturas ajustadas, o passeio por setor e os painéis históricos de 1965 e 1972. Dimensões do passeio e posição do pedestal foram estimadas a partir das imagens disponíveis.

A versão do pátio do Chaco abre a frente para o gramado, mantém a mureta de vidro e leva o Quarentinha para junto da Central, à frente da cobertura recuada.
