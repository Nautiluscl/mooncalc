FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html manifest.webmanifest estilo.css *.js /usr/share/nginx/html/
COPY iconos /usr/share/nginx/html/iconos
COPY miniaturas /usr/share/nginx/html/miniaturas
