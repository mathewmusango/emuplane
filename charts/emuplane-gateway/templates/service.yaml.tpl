apiVersion: v1
kind: Service
metadata:
  name: emuplane-gateway
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  selector:
    app.kubernetes.io/name: gateway
  ports:
    - name: gateway
      port: 4571
      targetPort: gateway
