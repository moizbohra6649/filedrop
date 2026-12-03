#=========================================================================#
# FileDrop — HestiaCP Nginx PROXY template (servers with Nginx + Apache)  #
# Sends the domain to the FileDrop app on 127.0.0.1:3210.                 #
# Install as root: copy filedrop.tpl + filedrop.stpl to                   #
#   /usr/local/hestia/data/templates/web/nginx/                           #
# then set the domain's Proxy Template to "filedrop".                     #
#=========================================================================#

server {
    listen      %ip%:%proxy_port%;
    server_name %domain_idn% %alias_idn%;
    error_log   /var/log/nginx/domains/%domain%.error.log error;

    include %home%/%user%/conf/web/%domain%/nginx.forcessl.conf*;

    # big files arrive in 8 MB chunks; small files in batches of up to 100 MB
    client_max_body_size 110m;

    location / {
        proxy_pass http://127.0.0.1:3210;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    location /error/ {
        alias %home%/%user%/web/%domain%/document_errors/;
    }

    include %home%/%user%/conf/web/%domain%/nginx.conf_*;
}
