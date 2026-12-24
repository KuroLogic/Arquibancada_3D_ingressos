# Curuzu 360

Protótipo de visualização 3D da Curuzu e de escolha de setores para uma partida demonstrativa.

![Vista ilustrativa da Curuzu](Curuzu-360/assets/curuzu-patio-chaco-aerea.jpg)

Esta versão inclui o pátio aberto do Chaco, a cobertura recuada e a estátua do Quarentinha junto à arquibancada Central. A [cena editável do Blender](Curuzu-360/modelos/Estadio_Curuzu_Patio_Chaco_Aberto.blend) e o [GLB usado pelo site](Curuzu-360/assets/curuzu-patio-chaco.glb) ficam na pasta `Curuzu-360/`.

## Experimentar localmente

Sirva a pasta `Curuzu-360` por HTTP. Por exemplo, com Python 3 instalado:

```sh
cd Curuzu-360
python3 -m http.server 8000
```

Abra <http://localhost:8000/> no navegador. A aplicação está em [Curuzu-360/index.html](Curuzu-360/index.html). Consulte o [README detalhado](Curuzu-360/README.md) para estrutura e publicação.

## Limites da demonstração

A partida, os preços e o ingresso são demonstrativos: não há cobrança e o ingresso de teste não vale para entrada. O modelo é ilustrativo; a vista pode variar conforme o assento. Medidas e detalhes estimados precisam de validação com referências do estádio.
