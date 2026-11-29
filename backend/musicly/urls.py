from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve as media_serve

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/songhub/", include("songhub.urls")),
    path("api/", include("catalog.urls")),
]

# django.conf.urls.static.static() disappears when DEBUG is off, which is
# exactly when the deployed API needs it.
urlpatterns += [
    re_path(r"^media/(?P<path>.*)$", media_serve, {"document_root": settings.MEDIA_ROOT}),
]
