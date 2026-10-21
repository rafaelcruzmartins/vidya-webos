FROM alpine:3.20
RUN apk add --no-cache curl openssh-client tini tzdata
COPY renew.sh /usr/local/bin/renew.sh
RUN chmod +x /usr/local/bin/renew.sh && adduser -D -H renew
USER renew
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["/usr/local/bin/renew.sh"]
