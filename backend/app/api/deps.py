from fastapi import Depends
from sqlalchemy.orm import Session
from app.database.init_db import init_db
from app.database.session import get_db
from app.models.models import User


def get_current_user(db: Session = Depends(get_db)) -> User:
    user = db.query(User).first()
    if not user:
        user = init_db(db)
    return user
