# Astroinformática - Guía Completa

Recursos abiertos y herramientas interactivas en español para estudiar astronomía, explorar datos del cielo y acercar la astroinformática a estudiantes, docentes y aficionadas.

## Contenido

- Portal astronómico interactivo y adaptable a dispositivos móviles.
- Calculadoras y simuladores educativos.
- Galería del Sistema Solar.
- Base de conocimiento astronómico.
- Cuestionario y juego educativo.

## Ejecutar localmente

No requiere dependencias ni compilación:

```powershell
cd "C:\Users\sebas\OneDrive\Desktop\Astroinformatica - Guia Completa"
python -m http.server 8000
```

Abre `http://localhost:8000` en el navegador.

También puedes publicar el directorio raíz en GitHub Pages, Cloudflare Pages o cualquier hosting de archivos estáticos.

## Estructura

```text
.
|-- index.html
|-- style.css
|-- js/
|   |-- app.js
|   |-- astronomy-kb.js
|   |-- config.js
|   `-- data.js
|-- CONTRIBUTING.md
|-- LICENSE
`-- README.md
```

## Principios del proyecto

- Información verificable y escrita en lenguaje claro.
- Separación entre datos, interfaz y conocimientos educativos.
- Acceso público sin credenciales ni servicios privados.
- Contribuciones pequeñas, reproducibles y bien documentadas.

## Referencias sugeridas

- [NASA Open Data](https://data.nasa.gov/)
- [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/)
- [IAU - International Astronomical Union](https://www.iau.org/)
- [Open Astronomy](https://openastronomy.org/)
- [Astropy](https://www.astropy.org/)
- [AstroPy Documentation](https://docs.astropy.org/)
- [ESASky](https://sky.esa.int/)

Las referencias científicas se deben conservar junto a las fuentes utilizadas en cada ejercicio o dato.

## Contribuir

Las contribuciones son bienvenidas. Consulta `CONTRIBUTING.md` antes de enviar cambios.

## Licencia

El código del proyecto se distribuye bajo la licencia MIT. Consulta `LICENSE`.
