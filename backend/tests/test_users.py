from models import UserStore


def test_user_store_local_crud(monkeypatch):
    monkeypatch.delenv("USERS_TABLE", raising=False)
    store = UserStore()

    user = store.create(email="Test@Example.com", display_name="Test User", profile={"k": "v"})
    assert user.id
    assert user.email == "Test@Example.com"

    fetched = store.get(user.id)
    assert fetched is not None
    assert fetched.id == user.id
    assert fetched.display_name == "Test User"

    by_email = store.get_by_email("test@example.com")
    assert by_email is not None
    assert by_email.id == user.id

    assert user.id in store.list_all()

    assert store.delete(user.id) is True
    assert store.get(user.id) is None

