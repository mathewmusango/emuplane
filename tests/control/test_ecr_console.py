"""The ECR pages have to answer a hard refresh: the server hands the SPA every deep link.

A page reached by clicking works from the client router alone. A page reached by reloading
the address bar is the server's decision, so each one has to be a console route.
"""

from __future__ import annotations


def test_a_repository_deep_link_is_the_console_route(control):
    assert control.is_console_route("/ecr/home")
    assert control.is_console_route("/ecr/registry")
    assert control.is_console_route("/ecr/repositories/team%2Fapi")
    # The API is not a page: it must never be answered with the SPA.
    assert not control.is_console_route("/api/browse")
